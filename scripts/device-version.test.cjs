'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { verifyDevice, readApprovedReference } = require('./device-version.cjs');

const serial = 'test-device';
const apkPath = '/data/app/~~fixture/com.paksho.worker-fixture/base.apk';
const artifact = {
  packageId: 'com.paksho.worker', versionCode: '2', versionName: '1.1.0',
  signerSha256: 'a'.repeat(64), apkSha256: 'b'.repeat(64), debuggable: false, channel: 'production',
};
const record = {
  schema: 1, stage: 'release-production', role: 'worker',
  commit: 'c'.repeat(40), serverEnvironment: 'https://pakshu.ir/api', ...artifact,
};

const approval = {
  kind: 'paksho-approved-production-v1', role: 'worker', commit: record.commit,
  packageId: artifact.packageId, apkSha256: artifact.apkSha256, signerSha256: artifact.signerSha256,
};

function device(flags = {}) {
  const calls = [];
  const execute = args => {
    calls.push(args);
    switch (args[0] === 'devices' ? 'devices' : args[3]) {
      case 'devices': return serial + (flags.unauthorized ? '\tunauthorized\n' : '\tdevice\n');
      case 'pm': return 'package:' + apkPath + '\n';
      case 'sha256sum': return (flags.hash || artifact.apkSha256) + '  ' + apkPath;
      case 'dumpsys': return 'topResumedActivity=ActivityRecord{fixture u0 ' +
        (flags.foreground || artifact.packageId) + '/.MainActivity}';
      default: throw new Error('Unexpected ADB command: ' + args.join(' '));
    }
  };
  return { calls, execute };
}

test('matching production APK and active Android app permit the test', () => {
  const { calls, execute } = device();
  const result = verifyDevice('release-production', 'worker', serial, record, artifact, execute, approval);
  assert.equal(result.installedApkVerified, true);
  assert.equal(result.foregroundVerified, true);
  assert.equal(calls.length, 4);
});

for (const [label, expectedRecord, apk, error] of [
  ['development type', record, { ...artifact, debuggable: true }, /Release mode/],
  ['staging channel', record, { ...artifact, channel: 'staging' }, /OTA channel/],
  ['other package', record, { ...artifact, packageId: 'com.paksho.customer' }, /Package does not match/],
  ['wrong signer', { ...record, signerSha256: 'd'.repeat(64) }, artifact, /signerSha256/],
  ['wrong archive hash', { ...record, apkSha256: 'd'.repeat(64) }, artifact, /apkSha256/],
  ['wrong production API', { ...record, serverEnvironment: 'staging' }, artifact, /Production API/],
]) {
  test(label + ' stops before any device command', () => {
    const { calls, execute } = device();
    assert.throws(() => verifyDevice('release-production', 'worker', serial, expectedRecord, apk, execute, approval), error);
    assert.deepEqual(calls, []);
  });
}

test('different installed bytes stop before checking the foreground app', () => {
  const { calls, execute } = device({ hash: 'd'.repeat(64) });
  assert.throws(() => verifyDevice('release-production', 'worker', serial, record, artifact, execute, approval), /does not match the built artifact/);
  assert.equal(calls.length, 3);
});

test('wrong foreground app and unauthorized ADB each reject acceptance', () => {
  const wrongApp = device({ foreground: 'com.paksho.worker.dev' });
  assert.throws(() => verifyDevice('release-production', 'worker', serial, record, artifact, wrongApp.execute, approval), /not the active/);
  const unauthorized = device({ unauthorized: true });
  assert.throws(() => verifyDevice('release-production', 'worker', serial, record, artifact, unauthorized.execute, approval), /unauthorized/);
  assert.equal(unauthorized.calls.length, 1);
});

test('validates reference bytes against the digest supplied independently', () => {
  const bytes = Buffer.from(JSON.stringify(approval));
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(readApprovedReference(bytes, digest), approval);
  assert.throws(() => readApprovedReference(bytes), /independently supplied/);
  assert.throws(() => readApprovedReference(Buffer.concat([bytes, Buffer.from(' ')]), digest), /SHA-256 mismatch/);
});

for (const [label, reference, error] of [
  ['missing reference', undefined, /independent production approval/],
  ['approval for another role', { ...approval, role: 'customer' }, /independent production approval/],
  ['unapproved commit', { ...approval, commit: 'd'.repeat(40) }, /commit mismatch/],
  ['unapproved APK bytes', { ...approval, apkSha256: 'd'.repeat(64) }, /apkSha256/],
  ['unapproved signer', { ...approval, signerSha256: 'd'.repeat(64) }, /signerSha256/],
]) {
  test(label + ' stops even when the APK and its own record agree', () => {
    const { calls, execute } = device();
    assert.throws(() => verifyDevice('release-production', 'worker', serial, record, artifact, execute, reference), error);
    assert.deepEqual(calls, []);
  });
}

test('isolated worker requires its dedicated package, OTA channel, and local API', () => {
  const stage = 'release-isolated';
  const apk = { ...artifact, packageId: 'com.paksho.worker.isolatedrelease', channel: 'isolated-ota-20261213' };
  const manifest = { ...record, ...apk, stage, serverEnvironment: 'http://127.0.0.1:4000/api' };
  const { execute } = device({ foreground: apk.packageId });
  assert.equal(verifyDevice(stage, 'worker', serial, manifest, apk, execute).foregroundVerified, true);
  assert.throws(() => verifyDevice(stage, 'worker', serial, manifest, artifact, execute), /Package does not match/);
  assert.throws(() => verifyDevice(stage, 'worker', serial, manifest, { ...apk, channel: 'staging' }, execute), /OTA channel/);
  assert.throws(() => verifyDevice(stage, 'worker', serial, { ...manifest, serverEnvironment: record.serverEnvironment }, apk, execute), /Isolated API/);
});

test('isolated customer requires its own package and the same release safeguards', () => {
  const stage = 'release-isolated';
  const role = 'customer';
  const apk = { ...artifact, packageId: 'com.paksho.customer.isolatedrelease', channel: 'isolated-ota-20261213' };
  const manifest = { ...record, ...apk, stage, role, serverEnvironment: 'http://127.0.0.1:4000/api' };
  const matching = device({ foreground: apk.packageId });
  const result = verifyDevice(stage, role, serial, manifest, apk, matching.execute);
  assert.equal(result.installedApkVerified, true);
  assert.equal(result.foregroundVerified, true);
  assert.ok(matching.calls.some(args => args.includes(apk.packageId)));

  for (const [invalidRecord, invalidApk, error] of [
    [manifest, { ...apk, packageId: 'com.paksho.worker.isolatedrelease' }, /Package does not match/],
    [manifest, { ...apk, packageId: 'com.paksho.customer' }, /Package does not match/],
    [manifest, { ...apk, channel: 'production' }, /OTA channel/],
    [manifest, { ...apk, debuggable: true }, /Release mode/],
    [{ ...manifest, serverEnvironment: 'https://pakshu.ir/api' }, apk, /Isolated API/],
    [{ ...manifest, signerSha256: 'd'.repeat(64) }, apk, /signerSha256/],
    [{ ...manifest, apkSha256: 'd'.repeat(64) }, apk, /apkSha256/],
    [{ ...manifest, versionCode: '999' }, apk, /versionCode/],
    [{ ...manifest, role: 'worker' }, apk, /different stage or role/],
  ]) {
    const invalid = device({ foreground: apk.packageId });
    assert.throws(() => verifyDevice(stage, role, serial, invalidRecord, invalidApk, invalid.execute), error);
    assert.deepEqual(invalid.calls, []);
  }

  const wrongInstalled = device({ foreground: apk.packageId, hash: 'd'.repeat(64) });
  assert.throws(() => verifyDevice(stage, role, serial, manifest, apk, wrongInstalled.execute), /does not match the built artifact/);
  const wrongForeground = device({ foreground: 'com.paksho.worker.isolatedrelease' });
  assert.throws(() => verifyDevice(stage, role, serial, manifest, apk, wrongForeground.execute), /not the active/);
});

test('isolated approval pins the actual artifact for both roles even if its archive record agrees', () => {
  for (const role of ['customer', 'worker']) {
    const stage = 'release-isolated';
    const apk = { ...artifact, packageId: 'com.paksho.' + role + '.isolatedrelease',
      channel: 'isolated-ota-20261213', runtime: '1.1.0-isolated-ota-20261213' };
    const manifest = { ...record, ...apk, stage, role, serverEnvironment: 'http://127.0.0.1:4000/api' };
    const { calls, execute } = device({ foreground: apk.packageId });
    for (const key of ['apkSha256', 'signerSha256', 'runtime']) {
      assert.throws(() => verifyDevice(stage, role, serial, manifest, apk, execute,
        { ...apk, [key]: 'different' }), new RegExp('Approved isolated mismatch: ' + key));
    }
    assert.deepEqual(calls, []);
    assert.equal(verifyDevice(stage, role, serial, manifest, apk, execute, apk).foregroundVerified, true);
  }
});

test('staging worker requires the current package, staging channel, and approved HTTPS API', () => {
  const stage = 'release-staging';
  const apk = { ...artifact, packageId: 'com.paksho.worker', channel: 'staging', runtime: '1.1.0' };
  const manifest = { ...record, ...apk, stage, serverEnvironment: 'https://staging.pakshu.ir/api' };
  const { execute } = device({ foreground: apk.packageId });
  assert.equal(verifyDevice(stage, 'worker', serial, manifest, apk, execute).foregroundVerified, true);
  assert.throws(() => verifyDevice(stage, 'worker', serial, manifest, { ...apk, channel: 'production' }, execute), /OTA channel/);
  assert.throws(() => verifyDevice(stage, 'worker', serial,
    { ...manifest, serverEnvironment: 'https://pakshu.ir/api' }, apk, execute), /Staging API/);
  assert.throws(() => verifyDevice(stage, 'worker', serial,
    { ...manifest, serverEnvironment: 'http://127.0.0.1:4000/api' }, apk, execute), /Staging API/);
  assert.throws(() => verifyDevice(stage, 'worker', serial,
    { ...manifest, serverEnvironment: 'http://staging.pakshu.ir/api' }, apk, execute), /Staging API/);
});

test('staging customer keeps production and historical isolated API gates intact', () => {
  const stage = 'release-staging';
  const role = 'customer';
  const apk = { ...artifact, packageId: 'com.paksho.customer', channel: 'staging', runtime: '1.1.0' };
  const manifest = { ...record, ...apk, stage, role, serverEnvironment: 'https://staging.pakshu.ir/api' };
  const matching = device({ foreground: apk.packageId });
  assert.equal(verifyDevice(stage, role, serial, manifest, apk, matching.execute).installedApkVerified, true);
  const production = device();
  assert.equal(verifyDevice('release-production', 'worker', serial, record, artifact, production.execute, approval).foregroundVerified, true);
  assert.throws(() => verifyDevice('release-production', 'worker', serial,
    { ...record, serverEnvironment: 'https://staging.pakshu.ir/api' }, artifact, production.execute, approval), /Production API/);
  const isolatedApk = { ...artifact, packageId: 'com.paksho.customer.isolatedrelease', channel: 'isolated-ota-20261213' };
  const isolatedManifest = { ...record, ...isolatedApk, stage: 'release-isolated', role, serverEnvironment: 'http://127.0.0.1:4000/api' };
  assert.equal(verifyDevice('release-isolated', role, serial, isolatedManifest, isolatedApk,
    device({ foreground: isolatedApk.packageId }).execute).foregroundVerified, true);
  assert.throws(() => verifyDevice('release-isolated', role, serial,
    { ...isolatedManifest, serverEnvironment: 'https://staging.pakshu.ir/api' }, isolatedApk,
    device({ foreground: isolatedApk.packageId }).execute), /Isolated API/);
});

test('an isolated app merely resumed on another display is not the top app', () => {
  const stage = 'release-isolated';
  const apk = { ...artifact, packageId: 'com.paksho.worker.isolatedrelease', channel: 'isolated-ota-20261213' };
  const manifest = { ...record, ...apk, stage, serverEnvironment: 'http://127.0.0.1:4000/api' };
  const { execute } = device();
  assert.throws(() => verifyDevice(stage, 'worker', serial, manifest, apk, args => args[3] === 'dumpsys' ?
    'mResumedActivity: ActivityRecord{fixture u0 ' + apk.packageId + '/.MainActivity}\n' +
    'topResumedActivity=ActivityRecord{fixture u0 com.other/.MainActivity}' : execute(args)), /not the active/);
});
