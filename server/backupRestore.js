'use strict';

// Full backups require the committed tariff pair and both document stores.
// Never include configuration secrets or regenerate a missing publication journal.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { loadCommittedTariff } = require('./pricing/tariffPublication');

const FORMAT = 'paksho-backup';
const FORMAT_VERSION = 2;
const MANIFEST = 'manifest.json';
const DB_FILE = 'paksho.sqlite';
const TARIFF_FILE = 'tariff.json';
const JOURNAL_SUFFIX = '.publication.jsonl';
const JOURNAL_FILE = TARIFF_FILE + JOURNAL_SUFFIX;
const DOCS_DIR = 'worker-docs';
const GUARANTEE_DIR = 'worker-guarantees';

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function regular(file) {
  if (!fs.lstatSync(file).isFile()) throw new Error('Expected regular file (no symlinks).');
}

function directory(dir) {
  if (!dir || !fs.lstatSync(dir).isDirectory()) throw new Error('Required document directory missing or invalid.');
}

function listFilesRecursive(dir, base = dir) {
  directory(dir);
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRecursive(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
    else throw new Error('Unsupported entry in backup document directory.');
  }
  return out.sort();
}

function tableCounts(dbFile) {
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    const counts = {};
    for (const { name } of tables) {
      counts[name] = db.prepare('SELECT COUNT(*) AS n FROM "' + name.replace(/"/g, '""') + '"').get().n;
    }
    return counts;
  } finally { db.close(); }
}

function integrityOk(dbFile) {
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try { return db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok'; }
  finally { db.close(); }
}

function isNonEmptyDir(dir) {
  return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
}

// A configured document store must be explicit, even when intentionally empty.
// Verify that paper guarantee references in the SQLite snapshot can be restored.
function verifyGuaranteeReferences(dbFile, guarantDir) {
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='worker_guarantees'").get()) return;
    const ids = db.prepare("SELECT DISTINCT documentId FROM worker_guarantees WHERE method='PAPER'").all();
    for (const { documentId } of ids) {
      if (typeof documentId !== 'string' || !/^wd_[0-9a-f]{32}$/.test(documentId)) throw new Error('Invalid paper guarantee document reference.');
      const matches = ['jpg', 'png', 'webp'].filter(ext => fs.existsSync(path.join(guarantDir, documentId + '.' + ext)));
      if (matches.length !== 1) throw new Error('Paper guarantee document missing or ambiguous.');
      regular(path.join(guarantDir, documentId + '.' + matches[0]));
    }
  } finally { db.close(); }
}

function pairHashes(tariffPath) {
  regular(tariffPath);
  regular(tariffPath + JOURNAL_SUFFIX);
  return [sha256File(tariffPath), sha256File(tariffPath + JOURNAL_SUFFIX)];
}

function samePair(a, b) { return a[0] === b[0] && a[1] === b[1]; }

// The existing publication loader may perform recovery. Run it ONLY on a
// disposable copy, reject any mutation (including aborting a pending publish),
// and never "repair" source/backup files or invent a journal.
function verifyTariffPair(tariffPath, companyId) {
  const expected = pairHashes(tariffPath);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-tariff-backup-'));
  const temp = path.join(scratch, TARIFF_FILE);
  try {
    fs.copyFileSync(tariffPath, temp);
    fs.copyFileSync(tariffPath + JOURNAL_SUFFIX, temp + JOURNAL_SUFFIX);
    if (!samePair(expected, pairHashes(temp)) || !samePair(expected, pairHashes(tariffPath))) {
      throw new Error('Tariff publication changed during backup verification.');
    }
    const env = { PAKSHO_TARIFF_FILE: temp };
    if (companyId != null) env.PAKSHO_COMPANY_ID = companyId;
    loadCommittedTariff(env);
    if (!samePair(expected, pairHashes(temp))) throw new Error('Tariff publication is incomplete; recovery would change the pair.');
    return expected;
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

// Resolve existing ancestors to guard against aliases/overlaps before writes.
function resolvedTarget(p) {
  let full = path.resolve(p);
  const suffix = [];
  while (!fs.existsSync(full)) { suffix.unshift(path.basename(full)); full = path.dirname(full); }
  return path.join(fs.realpathSync(full), ...suffix);
}
function ensureDisjoint(paths) {
  const resolved = paths.map(p => {
    if (typeof p !== 'string' || !p.trim()) throw new Error('All full backup/restore paths are required.');
    const r = resolvedTarget(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  });
  const overlaps = (a, b) => a === b || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep);
  for (let i = 0; i < resolved.length; i++) {
    for (let j = i + 1; j < resolved.length; j++) {
      if (overlaps(resolved[i], resolved[j]) || overlaps(resolved[j], resolved[i])) throw new Error('Backup/restore paths overlap.');
    }
  }
}

function inventory(dir) {
  directory(dir);
  const root = fs.readdirSync(dir).sort();
  const allowed = [DB_FILE, TARIFF_FILE, JOURNAL_FILE, DOCS_DIR, GUARANTEE_DIR, MANIFEST];
  if (root.some(name => !allowed.includes(name))) throw new Error('Unexpected files in backup.');
  for (const f of [DB_FILE, TARIFF_FILE, JOURNAL_FILE]) regular(path.join(dir, f));
  const docs = listFilesRecursive(path.join(dir, DOCS_DIR)).map(f => DOCS_DIR + '/' + f);
  const guarantees = listFilesRecursive(path.join(dir, GUARANTEE_DIR)).map(f => GUARANTEE_DIR + '/' + f);
  return { files: [DB_FILE, TARIFF_FILE, JOURNAL_FILE, ...docs, ...guarantees].sort(), counts: { workerDocs: docs.length, workerGuarantees: guarantees.length } };
}

function createBackup({ dbPath, tariffPath, workerDocDir, workerGuaranteeDocDir, outDir, includeWorkerDocs = true, companyId }) {
  if (!includeWorkerDocs) throw new Error('Full backup cannot omit worker documents.');
  ensureDisjoint([dbPath, tariffPath, tariffPath && tariffPath + JOURNAL_SUFFIX, workerDocDir, workerGuaranteeDocDir, outDir]);
  if (isNonEmptyDir(outDir)) throw new Error('پوشهٔ مقصد پشتیبان باید خالی باشد.');
  regular(dbPath);
  directory(workerDocDir);
  directory(workerGuaranteeDocDir);
  // Detect unstable document stores and tariff pair without touching source.
  const sourcePair = verifyTariffPair(tariffPath, companyId);
  const sourceDocs = [workerDocDir, workerGuaranteeDocDir].map(dir => {
    return listFilesRecursive(dir).map(rel => [rel, sha256File(path.join(dir, rel))]);
  });
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const dbOut = path.join(outDir, DB_FILE);
  const source = new DatabaseSync(dbPath, { timeout: 5000 });
  try { source.prepare('VACUUM INTO ?').run(dbOut); }
  finally { source.close(); }
  if (!integrityOk(dbOut)) throw new Error('Database backup integrity check failed.');

  const outTariff = path.join(outDir, TARIFF_FILE);
  fs.copyFileSync(tariffPath, outTariff);
  fs.copyFileSync(tariffPath + JOURNAL_SUFFIX, outTariff + JOURNAL_SUFFIX);
  if (!samePair(sourcePair, verifyTariffPair(outTariff, companyId))) throw new Error('Tariff changed during backup.');
  for (const [i, dir, dest] of [[0, workerDocDir, DOCS_DIR], [1, workerGuaranteeDocDir, GUARANTEE_DIR]]) {
    const target = path.join(outDir, dest);
    fs.cpSync(dir, target, { recursive: true });
    const describe = base => listFilesRecursive(base).map(rel => [rel, sha256File(path.join(base, rel))]);
    if (JSON.stringify(sourceDocs[i]) !== JSON.stringify(describe(target)) ||
        JSON.stringify(sourceDocs[i]) !== JSON.stringify(describe(dir))) throw new Error('Document store changed during backup.');
  }
  if (!samePair(sourcePair, pairHashes(tariffPath))) throw new Error('Tariff changed during backup.');
  verifyGuaranteeReferences(dbOut, path.join(outDir, GUARANTEE_DIR));
  const { files, counts } = inventory(outDir);
  const manifest = {
    format: FORMAT, formatVersion: FORMAT_VERSION, createdAt: new Date().toISOString(),
    tableCounts: tableCounts(dbOut), documentCounts: counts,
    files: files.map(rel => {
      const file = path.join(outDir, ...rel.split('/'));
      return { path: rel, bytes: fs.statSync(file).size, sha256: sha256File(file) };
    }),
    notIncluded: ['PAKSHO_DATA_ENCRYPTION_KEY', 'PAKSHO_ADMIN_PASSWORD', 'کلیدهای پیامک و پرداخت', 'فایل .env'],
  };
  // No success marker is written until all required components are verified.
  fs.writeFileSync(path.join(outDir, MANIFEST), JSON.stringify(manifest, null, 2), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  try { return verifyBackup(outDir, { companyId }); }
  catch (error) { fs.unlinkSync(path.join(outDir, MANIFEST)); throw error; }
}

function readManifest(backupDir) {
  const file = path.join(backupDir, MANIFEST);
  regular(file);
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (manifest.format !== FORMAT || manifest.formatVersion !== FORMAT_VERSION) {
    throw new Error('Unsupported or incomplete backup format; v1 cannot prove full restore. Preserve it; do not fabricate missing files.');
  }
  return manifest;
}

function verifyBackup(backupDir, { companyId } = {}) {
  const manifest = readManifest(backupDir);
  const { files, counts } = inventory(backupDir);
  if (!Array.isArray(manifest.files) ||
      JSON.stringify(manifest.files.map(e => e?.path).sort()) !== JSON.stringify(files) ||
      manifest.documentCounts?.workerDocs !== counts.workerDocs ||
      manifest.documentCounts?.workerGuarantees !== counts.workerGuarantees) throw new Error('Incomplete backup inventory.');
  for (const entry of manifest.files) {
    const full = path.join(backupDir, ...entry.path.split('/'));
    if (fs.statSync(full).size !== entry.bytes || sha256File(full) !== entry.sha256) throw new Error('فایل پشتیبان دستکاری یا خراب شده است.');
  }
  const database = path.join(backupDir, DB_FILE);
  if (!integrityOk(database)) throw new Error('Database backup integrity check failed.');
  verifyTariffPair(path.join(backupDir, TARIFF_FILE), companyId);
  verifyGuaranteeReferences(database, path.join(backupDir, GUARANTEE_DIR));
  return manifest;
}

function restoreBackup({ backupDir, dbPath, tariffPath, workerDocDir, workerGuaranteeDocDir, force = false, companyId }) {
  const manifest = verifyBackup(backupDir, { companyId });
  ensureDisjoint([backupDir, dbPath, tariffPath, tariffPath && tariffPath + JOURNAL_SUFFIX, workerDocDir, workerGuaranteeDocDir]);
  const targets = [dbPath, dbPath + '-wal', dbPath + '-shm', tariffPath, tariffPath + JOURNAL_SUFFIX];
  for (const p of targets) if (fs.existsSync(p)) regular(p);
  for (const d of [workerDocDir, workerGuaranteeDocDir]) if (fs.existsSync(d)) directory(d);
  if (!force && (targets.some(p => fs.existsSync(p)) || [workerDocDir, workerGuaranteeDocDir].some(isNonEmptyDir))) {
    throw new Error('مقصد از قبل داده دارد؛ برای بازنویسی force را بدهید.');
  }
  // Restore while the target service is stopped. Stage and verify the whole
  // archive before making destination changes; never read an unverified extra.
  const staged = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-restore-'));
  try {
    fs.cpSync(backupDir, staged, { recursive: true });
    const checked = verifyBackup(staged, { companyId });
    if (JSON.stringify(checked) !== JSON.stringify(manifest)) throw new Error('Backup changed during staging.');
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const tmpDb = dbPath + '.restore-' + crypto.randomUUID();
    try {
      fs.copyFileSync(path.join(staged, DB_FILE), tmpDb, fs.constants.COPYFILE_EXCL);
      if (!integrityOk(tmpDb)) throw new Error('Database restore integrity check failed.');
      fs.renameSync(tmpDb, dbPath);
    } finally { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); }
    for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });

    fs.mkdirSync(path.dirname(tariffPath), { recursive: true });
    fs.copyFileSync(path.join(staged, TARIFF_FILE), tariffPath);
    fs.copyFileSync(path.join(staged, JOURNAL_FILE), tariffPath + JOURNAL_SUFFIX);
    verifyTariffPair(tariffPath, companyId);
    for (const [dir, dest] of [[DOCS_DIR, workerDocDir], [GUARANTEE_DIR, workerGuaranteeDocDir]]) {
      if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(path.join(staged, dir), dest, { recursive: true });
      const expected = listFilesRecursive(path.join(staged, dir));
      if (JSON.stringify(expected) !== JSON.stringify(listFilesRecursive(dest)) ||
          expected.some(rel => sha256File(path.join(dest, rel)) !== sha256File(path.join(staged, dir, rel)))) throw new Error('Restored document store does not match backup.');
    }
    verifyGuaranteeReferences(dbPath, workerGuaranteeDocDir);
    return { tableCounts: tableCounts(dbPath), createdAt: manifest.createdAt, files: manifest.files.length };
  } finally { fs.rmSync(staged, { recursive: true, force: true }); }
}

module.exports = { createBackup, verifyBackup, restoreBackup, readManifest, MANIFEST, DB_FILE, TARIFF_FILE, JOURNAL_FILE, DOCS_DIR, GUARANTEE_DIR };
