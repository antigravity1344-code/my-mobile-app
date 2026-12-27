import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateIsolatedEvidence, beginIsolatedAcceptance, finishIsolatedAcceptance,
  validateApprovedIsolatedStaging, validateIsolatedStagingEvidence, beginIsolatedStagingAcceptance,
  finishIsolatedStagingAcceptance, readStagingDeploymentEvidence } from './verify-isolated-reference.mjs';

import { buildStagingHostEvidence, collectRuntimeBadge, createFreshStagingHostEvidenceCollector,
  inspectIsolatedListener, inspectIsolatedStagingTarget, validateIsolatedStagingHostEvidence } from './isolated-live-evidence.mjs';

const code = 'a'.repeat(40);
const digest = 'b'.repeat(64);
const app = role => ({
  packageId: 'com.paksho.' + role + '.isolatedrelease',
  apkSha256: digest, signerSha256: digest, versionCode: '3', versionName: '1.1.0-qa.3',
  runtime: '1.1.0-isolated-ota-20261213', channel: 'isolated-ota-20261213',
  api: 'http://127.0.0.1:4000/api', bundleCommit: code,
  bundleSource: role === 'worker' ? 'embedded' : 'ota',
  updateId: role === 'worker' ? null : '01234567-abcd-0123-abcd-0123456789ab',
});
const approved = {
  kind: 'paksho-approved-isolated-v2', status: 'approved', code,
  apps: { customer: app('customer'), worker: app('worker') },
  server: {
    commit: code, bind: '127.0.0.1:4005', sms: 'fake', mapAvailable: true,
    fixtureSha256: digest, tariffSha256: digest, tileManifestSha256: digest, addressIndexSha256: digest,
  },
  screens: { customerBooking: digest, customerMap: digest, workerOrder: digest, workerMap: digest, workerDocuments: digest, workerBank: digest, workerActualHours: digest },
};
const observed = {
  ...structuredClone(approved), kind: 'paksho-observed-isolated-v2',
  checks: {
    knownOrder: true, hostHttp: true, deviceHttp: true, customerAuthenticated: true, workerAuthenticated: true,
    customerMap: true, workerMap: true, gps: true, addressSearch: true, addressSaved: true, existingCashOrderContinued: true,
  },
};

const listener = async () => ({ pid: '42', commit: code, instance: 'process-A' });
const observe = (_serial, pkg) => app(pkg.includes('.customer.') ? 'customer' : 'worker');

function receiptSession(mutate = value => value) {
  const receipts = new Map();
  return {
    verifyDevice: () => {}, readListener: listener,
    requestReceipt: async (role, nonce) => {
      receipts.set(role, mutate([nonce, role.toUpperCase(), '42', code, app(role).api], role));
    },
    readRuntime: (serial, pkg) => {
      const role = pkg.includes('.customer.') ? 'customer' : 'worker';
      const fields = receipts.get(role);
      return { ...observe(serial, pkg), connectionReceipt: fields && 'PAKSHO-QA-RECEIPT ' + fields.join(' ') };
    },
  };
}

test('fresh authenticated receipts agree for both roles on the verified device and process', async () => {
  const calls = [];
  const session = receiptSession();
  const identityOnly = { ...approved, screens: undefined, server: { commit: code, bind: '127.0.0.1:4005', sms: 'fake' } };
  const permit = await beginIsolatedAcceptance(identityOnly, digest, 'serial',
    { customer: 'c.json', worker: 'w.json' }, async role => calls.push(['foreground', role]), {
      ...session, verifyDevice: (...args) => calls.push(args),
      readRuntime: (serial, pkg) => { calls.push(['runtime', serial, pkg]); return session.readRuntime(serial, pkg); },
    });
  assert.equal(permit.kind, 'paksho-isolated-start-v1');
  assert.deepEqual(calls, [
    ['foreground', 'customer'], ['customer', 'serial', 'c.json', approved.apps.customer],
    ['runtime', 'serial', app('customer').packageId],
    ['foreground', 'worker'], ['worker', 'serial', 'w.json', approved.apps.worker],
    ['runtime', 'serial', app('worker').packageId],
  ]);
});

for (const [label, mutate] of [
  ['old challenge', fields => ['1700000000000.' + '0'.repeat(32), ...fields.slice(1)]],
  ['wrong role', fields => [fields[0], 'CUSTOMER', ...fields.slice(2)]],
  ['wrong PID', fields => [...fields.slice(0, 2), '99', ...fields.slice(3)]],
  ['wrong API', fields => [...fields.slice(0, 4), 'https://paksho.ir/api']],
  ['missing receipt', () => undefined],
]) {
  test(label + ' for one app blocks both-role acceptance', async () => {
    await assert.rejects(beginIsolatedAcceptance(approved, digest, 'serial', {}, async () => {},
      receiptSession((fields, role) => role === 'worker' ? mutate(fields) : fields)), /worker live connection receipt/);
  });
}

test('wrong bundle identity, wrong fixture and missing live evidence block device checks', async () => {
  const evidence = structuredClone(observed);
  evidence.apps.customer.updateId = null;
  evidence.apps.worker.bundleCommit = 'c'.repeat(40);
  evidence.server.fixtureSha256 = 'c'.repeat(64);
  evidence.checks.knownOrder = false;
  assert.throws(() => validateIsolatedEvidence(approved, evidence),
    /customer observed mismatch: updateId[\s\S]*worker observed mismatch: bundleCommit[\s\S]*fixtureSha256[\s\S]*knownOrder/);
});

test('rejects invalid approval, missing required role, and inconsistent artifact and bundle reference', () => {
  assert.throws(() => validateIsolatedEvidence({}, observed), /Approved isolated reference/);
  const reference = structuredClone(approved);
  delete reference.apps.worker;
  reference.apps.customer.bundleCommit = 'c'.repeat(40);
  assert.throws(() => validateIsolatedEvidence(reference, observed), /customer approved app identity[\s\S]*worker approved app identity/);
});

test('a verification failure for either role prevents successful acceptance', async () => {
  await assert.rejects(beginIsolatedAcceptance(approved, digest, 'serial', {}, async () => {},
    { ...receiptSession(), verifyDevice: role => { if (role === 'worker') throw Error('worker foreground mismatch'); } }), /worker foreground mismatch/);
});

test('a current bundle mismatch rejects a historical JSON even with a newly entered session ID', async () => {
  await assert.rejects(beginIsolatedAcceptance(approved, digest,
    'serial', {}, async () => {}, {
      ...receiptSession(),
      readRuntime: (serial, pkg) => ({ ...observe(serial, pkg), bundleCommit: 'c'.repeat(40) }),
    }), /customer live runtime mismatch: bundleCommit/);
});

function badge(role, packageId = app(role).packageId) {
  const value = app(role);
  const fields = ['نسخه: ' + value.bundleCommit, 'وضعیت: بدون تغییر ثبت‌نشده',
    'OTA: ' + (role === 'worker' ? 'نسخهٔ داخل APK' : 'به‌روزرسانی دریافت‌شده'),
    'شناسهٔ به‌روزرسانی: ' + (value.updateId ?? 'نامشخص'),
    'نسخهٔ پایه: ' + value.runtime, 'کانال: ' + value.channel];
  return '<hierarchy><node package="' + packageId + '" text="' + fields.join('&#10;') + '"/></hierarchy>';
}

test('reads the expanded runtime badge directly from ADB stdout for the explicit device and package', () => {
  const calls = [];
  const runtime = collectRuntimeBadge('serial', app('customer').packageId, args => {
    calls.push(args);
    return args[2] === 'get-serialno' ? 'serial\n' : badge('customer');
  });
  assert.equal(runtime.updateId, app('customer').updateId);
  assert.equal(runtime.bundleCommit, code);
  assert.deepEqual(calls, [['-s', 'serial', 'get-serialno'],
    ['-s', 'serial', 'exec-out', 'uiautomator', 'dump', '/dev/tty']]);
});

test('rejects a response from another device or another package and missing runtime UI', () => {
  const pkg = app('customer').packageId;
  assert.throws(() => collectRuntimeBadge('serial', pkg, () => 'different-device'), /different ADB device/);
  for (const xml of [badge('worker'), '<hierarchy/>']) {
    assert.throws(() => collectRuntimeBadge('serial', pkg, args => args[2] === 'get-serialno' ? 'serial' : xml),
      /expanded runtime badge/);
  }
});

test('rejects a listener replaced during the same verification', async () => {
  let pid = 41;
  await assert.rejects(beginIsolatedAcceptance(approved, digest, 'serial', {}, async () => {}, {
    ...receiptSession(), readListener: async () => ({ pid: String(++pid), commit: code, instance: 'process-A' }),
  }), /server changed/);
});

test('reads the listener PID and parses the server startup commit through loopback only', async () => {
  const requests = [];
  const request = async (url, opts) => {
    requests.push(url);
    assert.equal(opts.redirect, 'error');
    return new Response(url.endsWith('/admin') ? 'const sourceIdentity = ' +
      JSON.stringify({ commit: code, dirty: false }) + ';' : '{}');
  };
  for (const [windows, row] of [
    [true, '  TCP  127.0.0.1:4005  0.0.0.0:0  LISTENING  45'],
    [false, 'LISTEN 0 511 127.0.0.1:4005 0.0.0.0:* users:(("node",pid=45,fd=19))'],
  ]) {
    assert.deepEqual(await inspectIsolatedListener({ windows, request, execute: () => row, processInstance: () => 'process-A' }), { pid: '45', commit: code, instance: 'process-A' });
  }
  assert.deepEqual(requests, [
    'http://127.0.0.1:4005/api/services/enabled', 'http://127.0.0.1:4005/admin',
    'http://127.0.0.1:4005/api/services/enabled', 'http://127.0.0.1:4005/admin',
  ]);
  await assert.rejects(inspectIsolatedListener({ windows: true,
    execute: () => 'TCP 0.0.0.0:4005 0.0.0.0:0 LISTENING 45',
    request: () => assert.fail('Unexpected HTTP request') }), /Unique PID/);
});

test('reads the receipt only from the same package as the runtime badge', () => {
  const pkg = app('customer').packageId;
  const receipt = 'PAKSHO-QA-RECEIPT ' + ['1700000000000.' + 'b'.repeat(32), 'CUSTOMER', '42', code, app('customer').api].join(' ');
  const dump = other => badge('customer').replace('</hierarchy>', '<node package="' + other +
    '" text="' + receipt + '"/></hierarchy>');
  const read = other => collectRuntimeBadge('serial', pkg, args => args[2] === 'get-serialno' ? 'serial' : dump(other));
  assert.equal(read(pkg).connectionReceipt, receipt);
  assert.equal(read(app('worker').packageId).connectionReceipt, undefined);
});

test('stage two validates functional results and rechecks both live roles from stage one', async () => {
  const session = await beginIsolatedAcceptance(approved, digest, 'serial', {}, async () => {}, receiptSession());
  const evidence = { ...observed, sessionId: session.sessionId, capturedAt: session.startedAt };
  const rolesChecked = [];
  await finishIsolatedAcceptance(approved, digest, session, evidence, 'serial', {}, async () => {}, {
    ...receiptSession(), verifyDevice: role => rolesChecked.push(role),
  });
  assert.deepEqual(rolesChecked, ['customer', 'worker']);
  for (const [actual, serial, error] of [
    [{ ...evidence, screens: {} }, 'serial', /Unverified screenshot/],
    [{ ...evidence, sessionId: 'f'.repeat(64) }, 'serial', /not bound/],
    [{ ...evidence, capturedAt: session.startedAt - 1 }, 'serial', /not bound/],
    [evidence, 'different-device', /not bound/],
  ]) {
    await assert.rejects(finishIsolatedAcceptance(approved, digest, session, actual, serial, {},
      async () => assert.fail('Unexpected prompt')), error);
  }
});

test('stage two rejects changes to an installed APK, the active OTA or the server process', async () => {
  const session = await beginIsolatedAcceptance(approved, digest, 'serial', {}, async () => {}, receiptSession());
  const evidence = { ...observed, sessionId: session.sessionId, capturedAt: session.startedAt };
  for (const [override, error] of [
    [{ verifyDevice: role => { if (role === 'worker') throw Error('Installed APK does not match the built artifact.'); } }, /Installed APK/],
    [{ readRuntime: (_serial, pkg) => ({ ...observe(_serial, pkg), updateId: 'different-update' }) }, /live runtime mismatch: updateId/],
    [{ readListener: async () => ({ pid: '42', commit: code, instance: 'process-B' }) }, /server changed since stage one/],
  ]) {
    await assert.rejects(finishIsolatedAcceptance(approved, digest, session, evidence, 'serial', {},
      async () => {}, { ...receiptSession(), ...override }), error);
  }
});

const stagingApi = 'https://staging.pakshu.ir/api';
const stagingApp = role => ({
  packageId: 'com.paksho.' + role, apkSha256: digest, signerSha256: digest, versionCode: '2', versionName: '1.1.0',
  runtime: '1.1.0', channel: 'staging', api: stagingApi, bundleCommit: code, bundleSource: 'embedded', updateId: null,
});
function stagingDeploymentRecord(overrides = {}) {
  return {
    kind: 'paksho-staging-deployment-evidence-v1',
    code,
    commit: code,
    bind: '127.0.0.1:4005',
    sms: 'fake',
    pid: '42',
    instance: 'process-A',
    capturedAt: 1_699_999_999_000,
    sqliteNamespace: 'mnt:[staging]',
    sqliteInode: '42',
    sqliteFd: '7',
    sqlitePath: '/var/lib/paksho-staging/data/paksho.sqlite',
    independentDatabase: true,
    productionFileAccess: false,
    productionNetworkAccess: false,
    realKeysPresent: false,
    operationalIsolationVerified: true,
    stagingEffectiveSettingsVerified: true,
    stagingSecretIndependenceVerified: true,
    ...overrides,
  };
}
function serializeJson(value) {
  return Buffer.from(JSON.stringify(value, null, 2) + '\n');
}
function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
function buildStagingDeploymentEvidence(overrides = {}) {
  const bytes = serializeJson(stagingDeploymentRecord(overrides));
  return { bytes, sha256: sha256Bytes(bytes) };
}
function buildStagingApproved(deploymentSha256, overrides = {}) {
  return {
    kind: 'paksho-approved-isolated-staging-v1', status: 'approved', code,
    apps: { customer: stagingApp('customer'), worker: stagingApp('worker') },
    server: {
      commit: code, bind: '127.0.0.1:4005', sms: 'fake', independentDatabase: true, mapAvailable: true,
      fixtureSha256: digest, tariffSha256: digest, tileManifestSha256: digest, addressIndexSha256: digest,
      sqliteNamespace: 'mnt:[staging]', sqliteInode: '42', sqliteFd: '7',
      sqlitePath: '/var/lib/paksho-staging/data/paksho.sqlite',
      stagingDeploymentEvidenceSha256: deploymentSha256,
    },
    screens: {
      customerBooking: digest, customerMap: digest, workerOrder: digest, workerMap: digest,
      workerDocuments: digest, workerBank: digest, workerActualHours: digest,
    },
    ...overrides,
  };
}
const stagingDeployment = buildStagingDeploymentEvidence();
const stagingApproved = buildStagingApproved(stagingDeployment.sha256);
const stagingHostBase = {
  pid: '42', instance: 'process-A', commit: code, dirty: false, bind: '127.0.0.1:4005', sms: 'fake',
  independentDatabase: true, productionFileAccess: false, productionNetworkAccess: false, realKeysPresent: false,
  operationalIsolationVerified: true, stagingEffectiveSettingsVerified: true,
  stagingSecretIndependenceVerified: false,
  sqlite: { namespace: 'mnt:[staging]', inode: '42', fd: '7', path: '/var/lib/paksho-staging/data/paksho.sqlite' },
};
const stagingHostChallenge = 'c'.repeat(64);
const stagingHost = buildStagingHostEvidence(
  { ...stagingHostBase, capturedAt: 1_700_000_000_000, stagingSecretIndependenceVerified: true },
  stagingHostChallenge);
const stagingChecks = {
  knownOrder: true, hostHttp: true, deviceHttp: true, customerAuthenticated: true, workerAuthenticated: true,
  customerMap: true, workerMap: true, gps: true, addressSearch: true, addressSaved: true, existingCashOrderContinued: true,
};

function stagingStagingRequest(url, opts) {
  assert.equal(opts.redirect, 'error');
  return new Response('{}', { status: 200, url });
}

function freshStagingHostCollector(request = stagingStagingRequest) {
  let n = 0;
  return async () => {
    n++;
    const challenge = createHash('sha256').update('staging-checkpoint-' + n).digest('hex');
    const evidence = buildStagingHostEvidence({ ...stagingHostBase, capturedAt: 1_700_000_000_000 + n }, challenge);
    return inspectIsolatedStagingTarget({ hostEvidence: evidence, request, challenge });
  };
}

function stagingReceiptSession(mutate = value => value) {
  const receipts = new Map();
  return {
    verifyDevice: () => {},
    stagingDeploymentEvidenceBytes: stagingDeployment.bytes,
    collectStagingHostEvidence: freshStagingHostCollector(),
    requestReceipt: async (role, nonce) => {
      receipts.set(role, mutate([nonce, role.toUpperCase(), '42', code, stagingApi], role));
    },
    readRuntime: (_serial, pkg) => {
      const role = pkg.endsWith('.customer') ? 'customer' : 'worker';
      const fields = receipts.get(role);
      return { ...stagingApp(role), connectionReceipt: fields && 'PAKSHO-QA-RECEIPT ' + fields.join(' ') };
    },
  };
}

function fullObservedStaging(permit, mutate = value => value) {
  return mutate({
    kind: 'paksho-observed-isolated-staging-v1', code, sessionId: permit.sessionId, capturedAt: permit.startedAt,
    apps: { customer: stagingApp('customer'), worker: stagingApp('worker') },
    server: { ...stagingApproved.server },
    checks: { ...stagingChecks },
    screens: { ...stagingApproved.screens },
  });
}

test('historical isolated approval still rejects the HTTPS staging API', () => {
  const reference = structuredClone(approved);
  reference.apps.customer.api = stagingApi;
  assert.throws(() => validateIsolatedEvidence(reference, observed), /customer approved app identity/);
});

test('staging HTTPS approval requires current packages and the exact approved API', () => {
  validateApprovedIsolatedStaging(stagingApproved);
  for (const mutate of [
    value => { value.apps.customer.api = 'https://pakshu.ir/api'; },
    value => { value.apps.worker.api = 'http://127.0.0.1:4000/api'; },
    value => { value.apps.customer.packageId = 'com.paksho.customer.isolatedrelease'; },
    value => { value.server.sqlitePath = '/var/lib/paksho/data/paksho.sqlite'; },
  ]) {
    const reference = structuredClone(stagingApproved);
    mutate(reference);
    assert.throws(() => validateApprovedIsolatedStaging(reference));
  }
});

test('serialized staging deployment evidence and approved reference hashes permit start and finish', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paksho-staging-deploy-'));
  const deploymentPath = join(dir, 'staging-deployment-evidence.json');
  const approvedPath = join(dir, 'approved-staging.json');
  writeFileSync(deploymentPath, serializeJson(stagingDeploymentRecord()));
  const deploymentBytes = readFileSync(deploymentPath);
  const deploymentSha256 = sha256Bytes(deploymentBytes);
  writeFileSync(approvedPath, serializeJson(buildStagingApproved(deploymentSha256)));
  const approvedBytes = readFileSync(approvedPath);
  const trustedDigest = sha256Bytes(approvedBytes);
  const approved = JSON.parse(approvedBytes.toString('utf8'));
  assert.equal(approved.server.stagingDeploymentEvidenceSha256, deploymentSha256);
  assert.equal(Object.hasOwn(JSON.parse(deploymentBytes.toString('utf8')), 'referenceDigest'), false);
  assert.notEqual(trustedDigest, deploymentSha256);
  readStagingDeploymentEvidence(deploymentBytes, approved);

  const session = {
    ...stagingReceiptSession(),
    stagingDeploymentEvidenceBytes: deploymentBytes,
  };
  const permit = await beginIsolatedStagingAcceptance(approved, trustedDigest, 'serial',
    { customer: 'c.json', worker: 'w.json' }, async () => {}, null, session);
  assert.equal(permit.kind, 'paksho-isolated-staging-start-v1');
  assert.equal(permit.referenceDigest, trustedDigest);
  const finishSession = {
    ...stagingReceiptSession(),
    stagingDeploymentEvidenceBytes: deploymentBytes,
    collectStagingHostEvidence: freshStagingHostCollector(),
  };
  await finishIsolatedStagingAcceptance(approved, trustedDigest, permit, fullObservedStaging(permit), 'serial',
    { customer: 'c.json', worker: 'w.json' }, async () => {}, null, finishSession);
});

test('serialized staging deployment evidence rejects a database identity that does not match live host', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paksho-staging-deploy-neg-'));
  const deploymentPath = join(dir, 'staging-deployment-evidence.json');
  const approvedPath = join(dir, 'approved-staging.json');
  writeFileSync(deploymentPath, serializeJson(stagingDeploymentRecord({ sqliteInode: '99' })));
  const deploymentBytes = readFileSync(deploymentPath);
  writeFileSync(approvedPath, serializeJson(buildStagingApproved(sha256Bytes(deploymentBytes))));
  const approvedBytes = readFileSync(approvedPath);
  const approved = JSON.parse(approvedBytes.toString('utf8'));
  await assert.rejects(
    beginIsolatedStagingAcceptance(approved, sha256Bytes(approvedBytes), 'serial',
      { customer: 'c.json', worker: 'w.json' }, async () => {}, null, {
        ...stagingReceiptSession(),
        stagingDeploymentEvidenceBytes: deploymentBytes,
      }),
    /database identity mismatch/);
});

test('staging deployment evidence must bind to the live PID, service start instance and a valid record time', async () => {
  const reject = async (overrides, message) => {
    const deployment = buildStagingDeploymentEvidence(overrides);
    await assert.rejects(
      beginIsolatedStagingAcceptance(buildStagingApproved(deployment.sha256), digest, 'serial',
        { customer: 'c.json', worker: 'w.json' }, async () => {}, null, {
          ...stagingReceiptSession(),
          stagingDeploymentEvidenceBytes: deployment.bytes,
        }),
      message);
  };
  await reject({ instance: 'process-B' }, /PID or service start time does not match the live server/);
  await reject({ pid: '43' }, /PID or service start time does not match the live server/);
  await reject({ pid: '0' }, /verified server PID/);
  await reject({ instance: '' }, /service instance and its start time/);
  await reject({ capturedAt: undefined }, /valid capturedAt timestamp/);
  await reject({ capturedAt: 'yesterday' }, /valid capturedAt timestamp/);
  await reject({ capturedAt: Date.now() + 3600000 }, /timestamp is in the future/);
  const fresh = buildStagingDeploymentEvidence();
  const permit = await beginIsolatedStagingAcceptance(buildStagingApproved(fresh.sha256), digest, 'serial',
    { customer: 'c.json', worker: 'w.json' }, async () => {}, null, {
      ...stagingReceiptSession(),
      stagingDeploymentEvidenceBytes: fresh.bytes,
    });
  assert.equal(permit.kind, 'paksho-isolated-staging-start-v1');
});

test('start-staging and finish-staging reject acceptance without deployment evidence', async () => {
  const session = stagingReceiptSession();
  const { stagingDeploymentEvidenceBytes, ...withoutDeployment } = session;
  await assert.rejects(
    beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial', { customer: 'c.json', worker: 'w.json' },
      async () => {}, null, withoutDeployment),
    /deployment evidence|Staging secret independence|Operational file and network/);
  const permit = await beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial', { customer: 'c.json', worker: 'w.json' },
    async () => {}, null, session);
  await assert.rejects(
    finishIsolatedStagingAcceptance(stagingApproved, digest, permit, fullObservedStaging(permit), 'serial',
      { customer: 'c.json', worker: 'w.json' }, async () => {}, null, withoutDeployment),
    /deployment evidence|Staging secret independence|Operational file and network/);
});

test('fresh staging receipts agree for both roles on the approved HTTPS API', async () => {
  const session = stagingReceiptSession();
  const permit = await beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial',
    { customer: 'c.json', worker: 'w.json' }, async () => {}, null, session);
  assert.equal(permit.kind, 'paksho-isolated-staging-start-v1');
  const finishSession = { ...stagingReceiptSession(), collectStagingHostEvidence: freshStagingHostCollector() };
  await finishIsolatedStagingAcceptance(stagingApproved, digest, permit, fullObservedStaging(permit), 'serial', {},
    async () => {}, null, finishSession);
});

test('staging finish rejects connection-only evidence without functional checks and screenshots', () => {
  const permit = { sessionId: 'c'.repeat(64), startedAt: 1_700_000_000_000 };
  const thin = {
    kind: 'paksho-observed-isolated-staging-v1', code, sessionId: permit.sessionId, capturedAt: permit.startedAt,
    apps: { customer: { packageId: 'com.paksho.customer', api: stagingApi }, worker: { packageId: 'com.paksho.worker', api: stagingApi } },
    server: { commit: code, bind: '127.0.0.1:4005', sms: 'fake', mapAvailable: true,
      fixtureSha256: digest, tariffSha256: digest, tileManifestSha256: digest, addressIndexSha256: digest,
      sqliteNamespace: 'mnt:[staging]', sqliteInode: '42', sqliteFd: '7', sqlitePath: stagingHost.sqlite.path },
  };
  assert.throws(() => validateIsolatedStagingEvidence(stagingApproved, thin), /Missing live staging evidence|Unverified staging screenshot/);
});

for (const [label, mutate] of [
  ['wrong role', fields => [fields[0], 'CUSTOMER', ...fields.slice(2)]],
  ['wrong nonce', fields => ['1700000000000.' + '0'.repeat(32), ...fields.slice(1)]],
  ['wrong API', fields => [...fields.slice(0, 4), 'https://pakshu.ir/api']],
  ['loopback API', fields => [...fields.slice(0, 4), 'http://127.0.0.1:4000/api']],
]) {
  test(label + ' blocks staging HTTPS acceptance', async () => {
    await assert.rejects(beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial', {}, async () => {},
      null, stagingReceiptSession((fields, role) => role === 'worker' ? mutate(fields) : fields)),
    /worker live connection receipt/);
  });
}

test('staging acceptance rejects a different session, server or independent database', async () => {
  const permit = await beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial', {}, async () => {},
    null, stagingReceiptSession());
  const finishSession = { ...stagingReceiptSession(), collectStagingHostEvidence: freshStagingHostCollector() };
  await assert.rejects(finishIsolatedStagingAcceptance(stagingApproved, digest, permit,
    fullObservedStaging(permit, value => ({ ...value, sessionId: 'f'.repeat(64) })), 'serial', {}, async () => {},
    null, finishSession), /not bound/);
  await assert.rejects(finishIsolatedStagingAcceptance(stagingApproved, digest, permit,
    fullObservedStaging(permit, value => ({ ...value, server: { ...value.server, sqliteInode: '99' } })),
    'serial', {}, async () => {}, null, finishSession), /Observed staging database mismatch|staging server mismatch/);
  await assert.rejects(beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial', {}, async () => {}, null, {
    ...stagingReceiptSession(),
    collectStagingHostEvidence: async () => inspectIsolatedStagingTarget({
      hostEvidence: buildStagingHostEvidence({
        ...stagingHostBase,
        capturedAt: 1_700_000_000_100,
        commit: 'c'.repeat(40),
      }, stagingHostChallenge, { capturedAt: 1_700_000_000_100 }),
      request: stagingStagingRequest,
      challenge: stagingHostChallenge,
    }),
  }), /server source mismatch|live server identity mismatch/);
});

test('staging SSH collector rejects timestamp bumps without a valid challenge proof', async () => {
  const challenge1 = 'a'.repeat(64);
  const challenge2 = 'b'.repeat(64);
  let calls = 0;
  let challengeIndex = 0;
  const collector = createFreshStagingHostEvidenceCollector('root@staging.example', {
    request: stagingStagingRequest,
    sshExecute: async (_target, challenge) => {
      calls++;
      const capturedAt = Date.now();
      if (calls === 1) {
        return JSON.stringify(buildStagingHostEvidence({ ...stagingHostBase, capturedAt }, challenge, { capturedAt }));
      }
      return JSON.stringify({
        ...stagingHostBase,
        capturedAt,
        evidenceChallenge: challenge,
        challengeProof: 'f'.repeat(64),
      });
    },
    randomChallenge: () => [challenge1, challenge2][challengeIndex++],
  });
  await collector();
  await assert.rejects(collector(), /challenge proof|challenge/);
});

test('staging acceptance rejects local JSON host evidence paths', async () => {
  await assert.rejects(beginIsolatedStagingAcceptance(stagingApproved, digest, 'serial', {}, async () => {},
    '/var/tmp/host-evidence.json', stagingReceiptSession()), /SSH/);
});

test('staging host evidence requires PID, start time, SHA, independent SQLite and no production access', () => {
  validateIsolatedStagingHostEvidence(stagingHost, { challenge: stagingHostChallenge });
  assert.throws(() => validateIsolatedStagingHostEvidence({ ...stagingHost, capturedAt: undefined },
    { challenge: stagingHostChallenge }));
  for (const patch of [
    { pid: '0' }, { instance: '' }, { commit: 'nope' }, { dirty: true },
    { independentDatabase: false }, { productionFileAccess: true }, { productionNetworkAccess: true },
    { realKeysPresent: true }, { operationalIsolationVerified: false }, { stagingEffectiveSettingsVerified: false },
    { stagingSecretIndependenceVerified: false }, { sqlite: { ...stagingHost.sqlite, path: '/var/lib/production/paksho.sqlite' } },
    { sqlite: { ...stagingHost.sqlite, inode: '' } },
  ]) {
    assert.throws(() => validateIsolatedStagingHostEvidence({ ...stagingHost, ...patch },
      { challenge: stagingHostChallenge }));
  }
});

test('staging HTTPS inspector talks only to the approved target and keeps loopback inspection unchanged', async () => {
  const requests = [];
  const request = async (url, opts) => {
    requests.push(url);
    assert.equal(opts.redirect, 'error');
    return new Response('{}', { status: 200, url });
  };
  const host = await inspectIsolatedStagingTarget({ request, hostEvidence: stagingHost, challenge: stagingHostChallenge });
  assert.equal(host.pid, '42');
  assert.equal(host.operationalIsolationVerified, true);
  assert.equal(host.stagingEffectiveSettingsVerified, true);
  assert.equal(host.independentDatabase, true);
  assert.equal(host.productionFileAccess, false);
  assert.equal(host.productionNetworkAccess, false);
  assert.equal(host.realKeysPresent, false);
  assert.equal(host.evidenceChallenge, stagingHostChallenge);
  assert.equal(host.challengeProof, stagingHost.challengeProof);
  assert.equal(host.dirty, false);
  assert.deepEqual(requests, ['https://staging.pakshu.ir/api/services/enabled']);
  await assert.rejects(inspectIsolatedStagingTarget({
    request: async () => {
      const response = new Response('{}', { status: 200 });
      Object.defineProperty(response, 'url', { value: 'https://pakshu.ir/api/services/enabled' });
      return response;
    },
    hostEvidence: stagingHost,
    challenge: stagingHostChallenge,
  }), /redirected away/);
  await assert.rejects(inspectIsolatedStagingTarget({
    request: async () => new Response('{}', { status: 200 }),
    hostEvidence: { ...stagingHost, productionNetworkAccess: true },
    challenge: stagingHostChallenge,
  }), /Production file or network access/);
  await assert.rejects(inspectIsolatedListener({ windows: true,
    execute: () => 'TCP 0.0.0.0:4005 0.0.0.0:0 LISTENING 45',
    request: () => assert.fail('Unexpected HTTP request') }), /Unique PID/);
});

test('isolated test app config accepts loopback and approved staging HTTPS only', () => {
  const config = fileURLToPath(new URL('../app.config.js', import.meta.url));
  const run = env => spawnSync(process.execPath, ['-e', 'require(process.argv[1])', config], {
    encoding: 'utf8', env: { ...process.env, PAKSHO_APP_VARIANT: 'customer', EXPO_PUBLIC_APP_FLAVOR: 'customer',
      EXPO_PUBLIC_PAKSHO_ISOLATED_TEST: '1', ...env },
  });
  assert.equal(run({ EXPO_PUBLIC_API_URL: 'http://127.0.0.1:4000/api' }).status, 0);
  assert.equal(run({ EXPO_PUBLIC_API_URL: stagingApi }).status, 0);
  for (const api of ['https://pakshu.ir/api', 'http://staging.pakshu.ir/api', stagingApi + '/', 'http://127.0.0.1:3000/api']) {
    const result = run({ EXPO_PUBLIC_API_URL: api });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /approved isolated or staging test API/);
  }
});
