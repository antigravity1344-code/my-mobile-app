import assert from 'node:assert/strict';
import test from 'node:test';
import { validateIsolatedEvidence, verifyIsolatedAcceptance } from './verify-isolated-reference.mjs';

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

test('both roles must be verified directly against the approved APK on the same device', async () => {
  const calls = [];
  await verifyIsolatedAcceptance(approved, observed, 'serial', { customer: 'c.json', worker: 'w.json' },
    async role => calls.push(['foreground', role]), (...args) => calls.push(args));
  assert.deepEqual(calls, [
    ['foreground', 'customer'], ['customer', 'serial', 'c.json', approved.apps.customer],
    ['foreground', 'worker'], ['worker', 'serial', 'w.json', approved.apps.worker],
  ]);
});

test('wrong bundle identity, wrong fixture and missing live evidence block device checks', async () => {
  const evidence = structuredClone(observed);
  evidence.apps.customer.updateId = null;
  evidence.apps.worker.bundleCommit = 'c'.repeat(40);
  evidence.server.fixtureSha256 = 'c'.repeat(64);
  evidence.checks.customerAuthenticated = false;
  await assert.rejects(verifyIsolatedAcceptance(approved, evidence, 'serial', {},
    () => assert.fail('Unexpected prompt'), () => assert.fail('Unexpected device probe')),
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
    role => { if (role === 'worker') throw Error('worker foreground mismatch'); }), /worker foreground mismatch/);
});
