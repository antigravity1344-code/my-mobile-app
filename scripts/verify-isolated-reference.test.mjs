import assert from 'node:assert/strict';
import test from 'node:test';
import { validateIsolatedEvidence, verifyIsolatedAcceptance } from './verify-isolated-reference.mjs';

import { collectRuntimeBadge, inspectIsolatedListener } from './isolated-live-evidence.mjs';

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
  screens: { customerBooking: digest, customerMap: digest, workerOrder: digest, workerMap: digest, workerDocuments: digest },
};
const observed = {
  ...structuredClone(approved), kind: 'paksho-observed-isolated-v2',
  checks: {
    knownOrder: true, hostHttp: true, deviceHttp: true, customerAuthenticated: true, workerAuthenticated: true,
    customerMap: true, workerMap: true, gps: true, addressSearch: true,
  },
};

const listener = async () => ({ pid: '42', commit: code });
const observe = (_serial, pkg) => app(pkg.includes('.customer.') ? 'customer' : 'worker');

test('even matching historical JSON cannot replace a live API and authenticated-request witness', async () => {
  const calls = [];
  await assert.rejects(verifyIsolatedAcceptance(approved, observed, 'serial',
    { customer: 'c.json', worker: 'w.json' }, async role => calls.push(['foreground', role]), {
      verifyDevice: (...args) => calls.push(args),
      readRuntime: (serial, pkg) => { calls.push(['runtime', serial, pkg]); return observe(serial, pkg); },
      readListener: listener,
    }), /Acceptance blocked: no live proof/);
  assert.deepEqual(calls, [
    ['foreground', 'customer'], ['customer', 'serial', 'c.json', approved.apps.customer],
    ['runtime', 'serial', app('customer').packageId],
    ['foreground', 'worker'], ['worker', 'serial', 'w.json', approved.apps.worker],
    ['runtime', 'serial', app('worker').packageId],
  ]);
});

test('wrong bundle identity, wrong fixture and missing live evidence block device checks', async () => {
  const evidence = structuredClone(observed);
  evidence.apps.customer.updateId = null;
  evidence.apps.worker.bundleCommit = 'c'.repeat(40);
  evidence.server.fixtureSha256 = 'c'.repeat(64);
  evidence.checks.customerAuthenticated = false;
  await assert.rejects(verifyIsolatedAcceptance(approved, evidence, 'serial', {},
    () => assert.fail('Unexpected prompt'), { verifyDevice: () => assert.fail('Unexpected device probe') }),
  /customer observed mismatch: updateId[\s\S]*worker observed mismatch: bundleCommit[\s\S]*fixtureSha256[\s\S]*customerAuthenticated/);
});

test('rejects invalid approval, missing required role, and inconsistent artifact and bundle reference', () => {
  assert.throws(() => validateIsolatedEvidence({}, observed), /Approved isolated reference/);
  const reference = structuredClone(approved);
  delete reference.apps.worker;
  reference.apps.customer.bundleCommit = 'c'.repeat(40);
  assert.throws(() => validateIsolatedEvidence(reference, observed), /customer approved app identity[\s\S]*worker approved app identity/);
});

test('a verification failure for either role prevents successful acceptance', async () => {
  await assert.rejects(verifyIsolatedAcceptance(approved, observed, 'serial', {}, async () => {},
    { verifyDevice: role => { if (role === 'worker') throw Error('worker foreground mismatch'); },
      readRuntime: observe, readListener: listener }), /worker foreground mismatch/);
});

test('a current bundle mismatch rejects a historical JSON even with a newly entered session ID', async () => {
  await assert.rejects(verifyIsolatedAcceptance(approved, { ...observed, sessionId: 'new', time: Date.now() },
    'serial', {}, async () => {}, {
      verifyDevice: () => {}, readListener: listener,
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
  await assert.rejects(verifyIsolatedAcceptance(approved, observed, 'serial', {}, async () => {}, {
    verifyDevice: () => {}, readRuntime: observe, readListener: async () => ({ pid: String(++pid), commit: code }),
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
    assert.deepEqual(await inspectIsolatedListener({ windows, request, execute: () => row }), { pid: '45', commit: code });
  }
  assert.deepEqual(requests, [
    'http://127.0.0.1:4005/api/services/enabled', 'http://127.0.0.1:4005/admin',
    'http://127.0.0.1:4005/api/services/enabled', 'http://127.0.0.1:4005/admin',
  ]);
  await assert.rejects(inspectIsolatedListener({ windows: true,
    execute: () => 'TCP 0.0.0.0:4005 0.0.0.0:0 LISTENING 45',
    request: () => assert.fail('Unexpected HTTP request') }), /Unique PID/);
});
