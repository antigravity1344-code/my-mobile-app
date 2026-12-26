'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { seedCommittedPolicy, loadCommittedTariff } = require('./pricing/tariffPublication');
const { createBackup, verifyBackup, restoreBackup, MANIFEST, JOURNAL_FILE } = require('./backupRestore');
const companyId = 'synthetic-fixture';
const documentId = 'wd_' + 'a'.repeat(32);
const digest = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const journal = p => p + '.publication.jsonl';

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-backup-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dbPath = path.join(root, 'live', 'paksho.sqlite');
  const tariffPath = path.join(root, 'live', 'tariff.json');
  const workerDocDir = path.join(root, 'live', 'worker-docs');
  const workerGuaranteeDocDir = path.join(root, 'live', 'worker-guarantees');
  fs.mkdirSync(workerDocDir, { recursive: true });
  fs.mkdirSync(workerGuaranteeDocDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE backup_probe (id INTEGER PRIMARY KEY, label TEXT); CREATE TABLE worker_guarantees (method TEXT, documentId TEXT)');
  db.prepare('INSERT INTO backup_probe (label) VALUES (?), (?)').run('fixture one', 'fixture two');
  db.prepare("INSERT INTO worker_guarantees VALUES ('PAPER',?)").run(documentId);
  db.close();
  fs.writeFileSync(path.join(workerDocDir, 'id.bin'), 'synthetic ordinary document');
  fs.writeFileSync(path.join(workerGuaranteeDocDir, documentId + '.jpg'), 'synthetic guarantee document');
  const env = { PAKSHO_TARIFF_FILE: tariffPath, PAKSHO_COMPANY_ID: companyId };
  const doc = { companyId, currencyUnit: 'minor', versions: [{ id: 'v-fixture', status: 'published', validFrom: '2020-01-01T00:00:00.000Z', validTo: null, services: { hour: { model: 'hourly', rate: 173, surcharges: [], factors: [], discounts: [] } } }] };
  assert.equal(seedCommittedPolicy(env, doc).ok, true);
  assert.equal(seedCommittedPolicy(env, doc).ok, true);
  return { root, dbPath, tariffPath, workerDocDir, workerGuaranteeDocDir, outDir: path.join(root, 'backup'), companyId };
}
function target(s) {
  return { backupDir: s.outDir, dbPath: path.join(s.root, 'new', 'db.sqlite'), tariffPath: path.join(s.root, 'new', 'tariff.json'), workerDocDir: path.join(s.root, 'new', 'worker-docs'), workerGuaranteeDocDir: path.join(s.root, 'new', 'worker-guarantees'), companyId };
}
function assertNoRestore(s) { assert.equal(fs.existsSync(path.join(s.root, 'new')), false); }
function editManifest(s, edit) {
  const p = path.join(s.outDir, MANIFEST), m = JSON.parse(fs.readFileSync(p, 'utf8'));
  edit(m); fs.writeFileSync(p, JSON.stringify(m));
}
function updateHash(s, rel) {
  const file = path.join(s.outDir, rel);
  editManifest(s, m => { const e = m.files.find(f => f.path === rel); e.bytes = fs.statSync(file).size; e.sha256 = digest(file); });
}

test('complete backup verifies DB, original tariff journal and both document stores; fresh restore loads committed tariff', t => {
  const s = setup(t), m = createBackup(s), dst = target(s);
  assert.equal(m.tableCounts.backup_probe, 2);
  assert.equal(m.formatVersion, 2);
  assert.equal(m.files.length, 5);
  assert.deepEqual(m.documentCounts, { workerDocs: 1, workerGuarantees: 1 });
  assert.ok(m.files.some(x => x.path === JOURNAL_FILE));
  assert.ok(verifyBackup(s.outDir, { companyId }));
  const r = restoreBackup(dst);
  assert.equal(r.files, 5);
  assert.equal(r.tableCounts.backup_probe, 2);
  assert.deepEqual(loadCommittedTariff({ PAKSHO_TARIFF_FILE: dst.tariffPath, PAKSHO_COMPANY_ID: companyId }), loadCommittedTariff({ PAKSHO_TARIFF_FILE: s.tariffPath, PAKSHO_COMPANY_ID: companyId }));
  assert.equal(digest(dst.tariffPath), digest(s.tariffPath));
  assert.equal(digest(journal(dst.tariffPath)), digest(journal(s.tariffPath)));
  assert.equal(digest(path.join(dst.workerDocDir, 'id.bin')), digest(path.join(s.workerDocDir, 'id.bin')));
  assert.equal(digest(path.join(dst.workerGuaranteeDocDir, documentId + '.jpg')), digest(path.join(s.workerGuaranteeDocDir, documentId + '.jpg')));
  const db = new DatabaseSync(dst.dbPath, { readOnly: true });
  try { assert.equal(db.prepare('SELECT documentId FROM worker_guarantees').get().documentId, documentId); }
  finally { db.close(); }
});

test('backup refuses non-empty destination', t => {
  const s = setup(t); fs.mkdirSync(s.outDir); fs.writeFileSync(path.join(s.outDir, 'keep'), 'retain');
  assert.throws(() => createBackup(s), /خالی باشد/);
  assert.equal(fs.readFileSync(path.join(s.outDir, 'keep'), 'utf8'), 'retain');
});
test('restore protects existing data including lone journal; explicit force replaces both stores', t => {
  const s = setup(t); createBackup(s); const d = target(s);
  fs.mkdirSync(path.dirname(d.tariffPath), { recursive: true });
  fs.writeFileSync(journal(d.tariffPath), 'existing journal');
  assert.throws(() => restoreBackup(d), /force/);
  assert.equal(fs.readFileSync(journal(d.tariffPath), 'utf8'), 'existing journal');
  assert.equal(fs.existsSync(d.dbPath), false);
  restoreBackup({ ...d, force: true });
  fs.writeFileSync(path.join(d.workerGuaranteeDocDir, 'stale.jpg'), 'fixture');
  assert.throws(() => restoreBackup(d), /force/);
  restoreBackup({ ...d, force: true });
  assert.equal(fs.existsSync(path.join(d.workerGuaranteeDocDir, 'stale.jpg')), false);
  assert.equal(digest(journal(d.tariffPath)), digest(journal(s.tariffPath)));
});

test('tampered tariff or guarantee file is rejected before restore', t => {
  const s = setup(t); createBackup(s);
  const p = path.join(s.outDir, 'worker-guarantees', documentId + '.jpg');
  fs.appendFileSync(p, 'corruption'); assert.throws(() => restoreBackup(target(s)), /خراب/); assertNoRestore(s);
  fs.copyFileSync(path.join(s.workerGuaranteeDocDir, documentId + '.jpg'), p);
  fs.appendFileSync(path.join(s.outDir, 'tariff.json'), ' ');
  assert.throws(() => restoreBackup(target(s)), /خراب/); assertNoRestore(s);
});
test('missing publication journal at source fails, no manifest', t => {
  const s = setup(t); fs.unlinkSync(journal(s.tariffPath));
  assert.throws(() => createBackup(s)); assert.equal(fs.existsSync(path.join(s.outDir, MANIFEST)), false);
});
test('mismatched tariff/journal even with recomputed manifest hashes is rejected', t => {
  const s = setup(t); createBackup(s);
  const p = path.join(s.outDir, 'tariff.json'); fs.appendFileSync(p, ' '); updateHash(s, 'tariff.json');
  assert.throws(() => verifyBackup(s.outDir)); assert.throws(() => restoreBackup(target(s))); assertNoRestore(s);
});
test('unfinished publication is rejected without changing the source pair', t => {
  const s = setup(t), p = journal(s.tariffPath);
  fs.appendFileSync(p, JSON.stringify({ state:'prepared', requestId:'pendingfixture', previousHash:digest(s.tariffPath), hash:'0'.repeat(64), revision:3 }) + '\n');
  const before = digest(p), tariffBefore = digest(s.tariffPath);
  assert.throws(() => createBackup(s), /incomplete|TARIFF|تعرفه/);
  assert.equal(digest(p), before); assert.equal(digest(s.tariffPath), tariffBefore);
  assert.equal(fs.existsSync(path.join(s.outDir, MANIFEST)), false);
});
test('v1 manifests and missing journal even with manifest entry removed are never accepted as complete', t => {
  const s = setup(t); createBackup(s);
  editManifest(s, m => { m.formatVersion = 1; });
  assert.throws(() => verifyBackup(s.outDir), /incomplete/);
  editManifest(s, m => { m.formatVersion = 2; m.files = m.files.filter(e => e.path !== JOURNAL_FILE); });
  fs.unlinkSync(path.join(s.outDir, JOURNAL_FILE));
  assert.throws(() => restoreBackup(target(s))); assertNoRestore(s);
});
test('missing guarantee source or absent referenced paper document rejects full backup', t => {
  const s = setup(t), f = path.join(s.workerGuaranteeDocDir, documentId + '.jpg');
  fs.unlinkSync(f);
  assert.throws(() => createBackup(s), /missing or ambiguous/);
  assert.equal(fs.existsSync(path.join(s.outDir, MANIFEST)), false);
  assert.throws(() => createBackup({ ...s, outDir: path.join(s.root, 'other'), workerGuaranteeDocDir: path.join(s.root, 'absent') }));
});
test('missing guarantee file with inventory and count edited is still rejected by SQLite reference', t => {
  const s = setup(t); createBackup(s);
  const rel = 'worker-guarantees/' + documentId + '.jpg';
  fs.unlinkSync(path.join(s.outDir, rel));
  editManifest(s, m => { m.files = m.files.filter(e => e.path !== rel); m.documentCounts.workerGuarantees = 0; });
  assert.throws(() => restoreBackup(target(s)), /missing or ambiguous/); assertNoRestore(s);
});
test('explicit empty document stores are supported, missing store and omitted manifest entry rejected', t => {
  const s = setup(t), db = new DatabaseSync(s.dbPath);
  db.exec('DELETE FROM worker_guarantees'); db.close();
  fs.unlinkSync(path.join(s.workerGuaranteeDocDir, documentId + '.jpg'));
  createBackup(s); const d = target(s); restoreBackup(d);
  assert.deepEqual(fs.readdirSync(d.workerGuaranteeDocDir), []);
  fs.rmdirSync(path.join(s.outDir, 'worker-guarantees'));
  assert.throws(() => verifyBackup(s.outDir));
});
test('unlisted document and overlap with archive are rejected', t => {
  const s = setup(t); createBackup(s);
  assert.throws(() => restoreBackup({ ...target(s), workerGuaranteeDocDir: s.outDir, force: true }), /overlap/);
  fs.writeFileSync(path.join(s.outDir, 'worker-guarantees', 'extra.jpg'), 'fixture');
  assert.throws(() => verifyBackup(s.outDir), /inventory/);
});
test('CLI resolves guarantee path, verifies and restores full synthetic backup; does not include secrets', t => {
  const s = setup(t), d = target(s);
  const envFor = x => ({ SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, PAKSHO_SQLITE_PATH:x.dbPath, PAKSHO_TARIFF_FILE:x.tariffPath, PAKSHO_COMPANY_ID:companyId, PAKSHO_WORKER_DOC_DIR:x.workerDocDir, PAKSHO_WORKER_GUARANTEE_DOC_DIR:x.workerGuaranteeDocDir, PAKSHO_DATA_ENCRYPTION_KEY:'synthetic-secret-not-for-backup' });
  const run = (cmd, env) => spawnSync(process.execPath, [path.join(__dirname, 'backupCli.js'), cmd, s.outDir], { env, encoding:'utf8' });
  for (const [cmd, env] of [['backup', envFor(s)], ['verify', envFor(s)], ['restore', envFor(d)]]) {
    const r = run(cmd, env); assert.equal(r.status, 0, r.stderr);
  }
  assert.equal(digest(path.join(d.workerGuaranteeDocDir, documentId + '.jpg')), digest(path.join(s.workerGuaranteeDocDir, documentId + '.jpg')));
  assert.equal(digest(journal(d.tariffPath)), digest(journal(s.tariffPath)));
  assert.equal(fs.readFileSync(path.join(s.outDir, MANIFEST), 'utf8').includes('synthetic-secret-not-for-backup'), false);
  fs.unlinkSync(path.join(s.outDir, JOURNAL_FILE));
  assert.notEqual(run('verify', envFor(s)).status, 0);
});
