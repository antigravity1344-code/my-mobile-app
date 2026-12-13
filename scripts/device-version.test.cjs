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


const { manifestOta } = require('./device-version.cjs');
const isoArtifact = { ...artifact, packageId:'com.paksho.worker.isolatedrelease', versionCode:'3', versionName:'1.1.0-qa.3',
  channel:'isolated-ota-20261213', runtimeVersion:'1.1.0-isolated-ota-20261213', updatesEnabled:true,
  updateUrl:'https://u.expo.dev/f862e6d0-5145-415e-84fd-9103fc88eaa9' };
const isoRecord = {...record, ...isoArtifact, stage:'release-isolated-ota', serverEnvironment:'http://127.0.0.1:4000/api'};
const isoReference = {...isoRecord, kind:'paksho-registered-isolated-v1'};
test('isolated stage verifies only the registered APK and active package', () => {
  const {execute}=device({foreground:isoArtifact.packageId});
  assert.equal(verifyDevice('release-isolated-ota','worker',serial,isoRecord,isoArtifact,execute,isoReference).installedApkVerified,true);
});
for(const [label,r,a,ref,err] of [
  ['missing reference',isoRecord,isoArtifact,null,/independent registered/],
  ['disabled OTA',isoRecord,{...isoArtifact,updatesEnabled:false},isoReference,/Isolated Release/],
  ['production channel',isoRecord,{...isoArtifact,channel:'production'},isoReference,/Isolated Release/],
  ['wrong runtime',isoRecord,{...isoArtifact,runtimeVersion:'wrong'},isoReference,/Isolated Release/],
  ['wrong project',isoRecord,{...isoArtifact,updateUrl:'https://u.expo.dev/wrong'},isoReference,/Isolated Release/],
  ['wrong API',{...isoRecord,serverEnvironment:'https://pakshu.ir/api'},isoArtifact,isoReference,/Isolated API/],
  ['wrong source',{...isoRecord,commit:'d'.repeat(40)},isoArtifact,isoReference,/commit mismatch/],
  ['wrong reference hash',isoRecord,isoArtifact,{...isoReference,apkSha256:'d'.repeat(64)},/apkSha256/],
]){
  test('isolated: '+label+' rejects before ADB',()=>{
    const {calls,execute}=device();
    assert.throws(()=>verifyDevice('release-isolated-ota','worker',serial,r,a,execute,ref),err);
    assert.deepEqual(calls,[]);
  });
}
test('reads actual aapt manifest OTA metadata including escaped header JSON',()=>{
  const m=[
    'E: meta-data (line=76)',
    'A: android:name(0x01010003)="expo.modules.updates.ENABLED" (Raw: "expo.modules.updates.ENABLED")',
    'A: android:value(0x01010024)=(type 0x12)0xffffffff',
    'E: meta-data (line=79)',
    'A: android:name(0x01010003)="expo.modules.updates.EXPO_UPDATE_URL"',
    'A: android:value(0x01010024)="'+isoArtifact.updateUrl+'"',
    'E: meta-data (line=82)',
    'A: android:name(0x01010003)="expo.modules.updates.EXPO_RUNTIME_VERSION"',
    'A: android:value(0x01010024)="'+isoArtifact.runtimeVersion+'"',
    'A: android:value(0x01010024)="{\\"expo-channel-name\\":\\"isolated-ota-20261213\\"}"',
  ].join('\n');
  assert.deepEqual(manifestOta(m),{channel:isoArtifact.channel,runtimeVersion:isoArtifact.runtimeVersion,updateUrl:isoArtifact.updateUrl,updatesEnabled:true});
  assert.equal(manifestOta(m.replace('0xffffffff','0x0')).updatesEnabled,false);
  assert.equal(manifestOta(m+'\n"expo-channel-name":"production"').channel,null);
});
