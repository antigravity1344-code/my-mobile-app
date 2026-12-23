'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { mkdtempSync, rmSync, mkdirSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

// Two real server processes with disposable SQLite and tariff files. The rates
// are synthetic, and fake SMS is configured for both processes.
test('company deployments keep staircase rates and subsequent changes independent', { timeout: 30000 }, async (t) => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'paksho-two-companies-'));
  const children = [];
  t.after(async () => {
    await Promise.all(children.map((child) => new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('exit', resolve);
      child.kill();
    })));
    rmSync(tmp, { recursive: true, force: true });
  });

  async function start(company, tariffFile) {
    const dir = path.join(tmp, company);
    mkdirSync(dir);
    const env = {
      ...process.env,
      NODE_ENV: 'test', PAKSHO_SMS_MODE: 'fake', KAVENEGAR_API_KEY: '',
      PAKSHO_COMPANY_ID: company, PAKSHO_PRICING_MODE: 'server',
      PAKSHO_ADMIN_PASSWORD: 'isolated-test-password',
      PAKSHO_DATA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      PAKSHO_QUOTE_SECRET: crypto.randomBytes(32).toString('hex'),
      PAKSHO_SQLITE_PATH: path.join(dir, 'data.sqlite'),
      PAKSHO_TARIFF_FILE: tariffFile || path.join(dir, 'tariff.json'),
      PAKSHO_WORKER_DOC_DIR: path.join(dir, 'docs'),
      PAKSHO_WORKER_GUARANTEE_DOC_DIR: path.join(dir, 'guarantees'),
    };
    const source = "const {app}=require('./index'); const s=app.listen(0,'127.0.0.1',()=>console.log('READY_PORT='+s.address().port));";
    const child = spawn(process.execPath, ['-e', source], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(child);
    let output = '';
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test server startup timed out')), 10000);
      child.stdout.on('data', (chunk) => {
        output += chunk.toString();
        const found = output.match(/READY_PORT=(\d+)/);
        if (found) { clearTimeout(timer); resolve(Number(found[1])); }
      });
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error('Test server exited: ' + code)); });
    });
    return { origin: `http://127.0.0.1:${port}`, tariff: env.PAKSHO_TARIFF_FILE, database: env.PAKSHO_SQLITE_PATH };
  }

  async function request(server, route, { token, body } = {}) {
    const response = await fetch(server.origin + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, json: await response.json() };
  }

  async function login(server) {
    const response = await request(server, '/api/admin/login', { body: { password: 'isolated-test-password' } });
    assert.equal(response.status, 200);
    return response.json.token;
  }

  const [a, b] = await Promise.all([start('company-a'), start('company-b')]);
  const [tokenA, tokenB] = await Promise.all([login(a), login(b)]);
  const ids = ['home_unit_cleaning', 'staircase_common_areas', 'office_company_cleaning', 'sofa_carpet_washing', 'hourly_labor', 'patient_companion', 'building_painting'];
  async function setup(server, token, base) {
    const rates = Object.fromEntries(ids.map((id) => [id, id === 'staircase_common_areas' ? base : 100000]));
    return request(server, '/api/admin/tariff-setup', { token, body: { requestId: 'company-test-setup', rates } });
  }
  assert.equal((await setup(a, tokenA, 400000)).status, 200);
  assert.equal((await setup(b, tokenB, 600000)).status, 200);

  async function quoted(server) {
    const response = await request(server, '/api/pricing/quote', { body: {
      serviceId: 'staircase_common_areas', quantity: 1,
      options: { floors: 4, unitsPerFloor: 2, parkingFloors: 0 },
    } });
    assert.equal(response.status, 200, JSON.stringify(response.json));
    return response.json.quote.total;
  }
  assert.equal(await quoted(a), 400000);
  assert.equal(await quoted(b), 600000);
  const beforeB = await request(b, '/api/admin/tariff-versions', { token: tokenB });
  assert.equal(beforeB.json.companyId, 'company-b');
  const readA = await request(a, '/api/admin/tariff-versions', { token: tokenA });
  assert.equal(readA.json.companyId, 'company-a');
  const previous = readA.json.versions.find((v) => v.status === 'published');
  const from = new Date(Date.now() + 2000).toISOString();
  const version = { id: 'company-a-new-prices', validFrom: from, validTo: null, services: previous.services };
  const stair = version.services.staircase_common_areas;
  stair.staircaseEnabled = true;
  stair.staircaseRates.baseRate = 500000;
  const registered = await request(a, '/api/admin/tariff-versions', { token: tokenA, body: {
    requestId: 'company-a-draft', baseRevision: readA.json.revision, version,
  } });
  assert.equal(registered.status, 200, JSON.stringify(registered.json));
  const published = await request(a, '/api/admin/tariff-versions/company-a-new-prices/publish', { token: tokenA, body: {
    requestId: 'company-a-publish', baseRevision: registered.json.revision, validFrom: from, validTo: null,
    supersede: { versionId: previous.id, validTo: from },
  } });
  assert.equal(published.status, 200, JSON.stringify(published.json));
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, Date.parse(from) - Date.now() + 100)));
  assert.equal(await quoted(a), 500000);
  assert.equal(await quoted(b), 600000);
  const afterB = await request(b, '/api/admin/tariff-versions', { token: tokenB });
  assert.deepEqual(afterB.json, beforeB.json);

  // An incorrectly configured third process must not expose A's tariff as its own.
  const wrong = await start('company-c', a.tariff);
  const wrongToken = await login(wrong);
  const sqlite = new DatabaseSync(wrong.database, { readOnly: true });
  const countBefore = sqlite.prepare('SELECT COUNT(*) AS count FROM staircase_tariffs').get().count;
  const denied = await request(wrong, '/api/admin/tariff-versions', { token: wrongToken });
  assert.equal(denied.status, 409);
  assert.equal(denied.json.code, 'TARIFF_INVALID');
  const publicRules = await request(wrong, '/api/services/enabled');
  assert.equal(publicRules.json.pricingRules.some((rule) => rule.serviceId === 'staircase_common_areas'), false);
  const wrongQuote = await request(wrong, '/api/pricing/quote', { body: {
    serviceId: 'staircase_common_areas', quantity: 1,
    options: { floors: 4, unitsPerFloor: 2, parkingFloors: 0 },
  } });
  assert.equal(wrongQuote.status, 409);
  assert.equal(wrongQuote.json.code, 'NO_TARIFF');
  const wrongDraft = await request(wrong, '/api/admin/tariff-versions', { token: wrongToken, body: {
    requestId: 'company-c-draft', baseRevision: published.json.revision, version,
  } });
  assert.equal(wrongDraft.status, 409);
  assert.equal(wrongDraft.json.code, 'TARIFF_INVALID');
  const wrongSetup = await setup(wrong, wrongToken, 777777);
  assert.equal(wrongSetup.status, 409);
  assert.equal(wrongSetup.json.code, 'TARIFF_INVALID');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM staircase_tariffs').get().count, countBefore);
  sqlite.close();
});
