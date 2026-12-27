'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { deviceApkPath, installedHash, packageFromBadging } = require('./verified-phone.cjs');

const packages = {
  development: { customer: 'com.paksho.dev', worker: 'com.paksho.worker.dev' },
  'release-taftan': { customer: 'com.paksho.customer.taftan', worker: 'com.paksho.worker.taftan' },
  'release-isolated': { customer: 'com.paksho.customer.isolatedrelease', worker: 'com.paksho.worker.isolatedrelease' },
  'release-staging': { customer: 'com.paksho.customer', worker: 'com.paksho.worker' },
  'release-production': { customer: 'com.paksho.customer', worker: 'com.paksho.worker' },
};

function requireMatch(ok, message) {
  if (!ok) throw new Error(message);
}

function run(exe, args) {
  return execFileSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 60000,
    maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function apkInfo(apk, tools) {
  const badging = run(tools.aapt, ['dump', 'badging', apk]);
  const version = badging.match(/^package:.* versionCode='([^']+)' versionName='([^']+)'/m);
  requireMatch(version, 'APK version information is missing.');
  const certs = run('java', ['-jar', tools.apksigner, 'verify', '--print-certs', apk]);
  const signers = [...certs.matchAll(/^Signer #\d+ certificate SHA-256 digest:\s*([a-f0-9]{64})\s*$/gmi)];
  requireMatch(signers.length === 1, 'Expected one verifiable APK signer.');
  const manifest = run(tools.aapt, ['dump', 'xmltree', apk, 'AndroidManifest.xml']);
  const channels = [...manifest.matchAll(/expo-channel-name[^\r\n]*?\b(isolated-ota-20261213|staging|production)\b/g)];
  const runtime = manifest.match(/EXPO_RUNTIME_VERSION[^\r\n]*\r?\n[^\r\n]*android:value[^\r\n]*="([^"]+)"/)?.[1] ?? null;
  return {
    runtime,
    packageId: packageFromBadging(badging), versionCode: version[1], versionName: version[2],
    signerSha256: signers[0][1].toLowerCase(),
    apkSha256: crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex'),
    debuggable: /^application-debuggable\b/m.test(badging),
    channel: channels.length && channels.every(match => match[1] === channels[0][1]) ? channels[0][1] : null,
  };
}

function checkStage(stage, role, artifact) {
  requireMatch(Object.hasOwn(packages, stage) && Object.hasOwn(packages[stage], role), 'Unknown stage or role.');
  requireMatch(artifact.packageId === packages[stage][role], 'Package does not match the test stage and role.');
  if (stage === 'development') {
    requireMatch(artifact.debuggable && artifact.channel !== 'production', 'Expected the isolated development app.');
  } else {
    const releaseChannels = { 'release-isolated': 'isolated-ota-20261213', 'release-production': 'production' };
    requireMatch(!artifact.debuggable && artifact.channel === (releaseChannels[stage] || 'staging'), 'Release mode or OTA channel does not match.');
  }
}

function expectedRecord(stage, role, record, artifact) {
  checkStage(stage, role, artifact);
  requireMatch(record.schema === 1, 'Unknown archive schema.');
  requireMatch(record.stage === stage && record.role === role, 'Archive record belongs to a different stage or role.');
  for (const key of ['packageId', 'apkSha256', 'signerSha256', 'versionCode', 'versionName']) {
    requireMatch(record[key] === artifact[key], 'Archive mismatch: ' + key);
  }
  requireMatch(typeof record.serverEnvironment === 'string' && record.serverEnvironment.trim(), 'Missing server environment.');
  if (stage === 'release-isolated') {
    requireMatch(record.serverEnvironment === 'http://127.0.0.1:4000/api', 'Isolated API is not the approved target.');
  }
  if (stage === 'release-staging') {
    requireMatch(record.serverEnvironment === 'https://staging.pakshu.ir/api', 'Staging API is not the approved target.');
  }
  if (stage === 'release-production') {
    requireMatch(record.serverEnvironment === 'https://pakshu.ir/api', 'Production API is not the approved target.');
  }
  if (record.commit !== null || stage === 'release-production') {
    requireMatch(/^[a-f0-9]{40}$/.test(record.commit || ''), 'Missing verified full source commit.');
  } else {
    requireMatch(typeof record.provenance === 'string' && record.provenance.trim(), 'Missing explanation for unknown source commit.');
  }
}

function findTools() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
    path.join(process.env.USERPROFILE || '', 'Android', 'Sdk');
  const win = process.platform === 'win32' ? '.exe' : '';
  const dirs = fs.readdirSync(path.join(sdk, 'build-tools')).filter(name => /^\d+\.\d+\.\d+$/.test(name))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  requireMatch(dirs.length, 'Android build-tools not found.');
  const base = path.join(sdk, 'build-tools', dirs[0]);
  return { adb: path.join(sdk, 'platform-tools', 'adb' + win),
    aapt: path.join(base, 'aapt' + win), apksigner: path.join(base, 'lib', 'apksigner.jar') };
}

function makeRecord(stage, role, apk, commit, serverEnvironment, provenance, tools) {
  const artifact = apkInfo(apk, tools);
  const record = { schema: 1, stage, role, filename: path.basename(apk), commit: commit === 'unknown' ? null : commit,
    serverEnvironment, provenance, ...artifact };
  expectedRecord(stage, role, record, artifact);
  return record;
}

function readApprovedReference(bytes, trustedDigest) {
  requireMatch(/^[a-f0-9]{64}$/.test(trustedDigest || ''), 'The independently supplied approval SHA-256 is required.');
  const actual = crypto.createHash('sha256').update(bytes).digest('hex');
  requireMatch(actual === trustedDigest, 'Approved reference SHA-256 mismatch.');
  return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
}

function verifyApprovedProduction(role, record, artifact, approval) {
  requireMatch(approval?.kind === 'paksho-approved-production-v1' && approval.role === role,
    'An independent production approval for this role is required.');
  requireMatch(approval.commit === record.commit, 'Approved production commit mismatch.');
  for (const key of ['packageId', 'apkSha256', 'signerSha256']) {
    requireMatch(approval[key] === artifact[key], 'Approved production mismatch: ' + key);
  }
}

function verify(stage, role, serial, recordPath, tools, approvalPath, approvalDigest, isolatedApproval) {
  requireMatch(/^[A-Za-z0-9._:-]+$/.test(serial), 'An explicit ADB device serial is required.');
  const record = JSON.parse(fs.readFileSync(recordPath, 'utf8').replace(/^\uFEFF/, ''));
  requireMatch(typeof record.filename === 'string' && /^[A-Za-z0-9._-]+\.apk$/.test(record.filename), 'Invalid archive APK filename.');
  const artifact = apkInfo(path.join(path.dirname(recordPath), record.filename), tools);
  let approval = isolatedApproval;
  if (stage === 'release-production') {
    requireMatch(fs.realpathSync(recordPath) !== fs.realpathSync(approvalPath),
      'The production approval must be separate from the archive record.');
    approval = readApprovedReference(fs.readFileSync(approvalPath), approvalDigest);
  }
  return verifyDevice(stage, role, serial, record, artifact, args => run(tools.adb, args), approval);
}

function verifyDevice(stage, role, serial, record, artifact, execute, approval) {
  expectedRecord(stage, role, record, artifact);
  if (stage === 'release-production') verifyApprovedProduction(role, record, artifact, approval);
  if ((stage === 'release-isolated' || stage === 'release-staging') && approval) {
    for (const key of ['packageId', 'apkSha256', 'signerSha256', 'versionCode', 'versionName', 'runtime', 'channel']) {
      requireMatch(approval[key] === artifact[key],
        (stage === 'release-staging' ? 'Approved staging mismatch: ' : 'Approved isolated mismatch: ') + key);
    }
  }
  const devices = execute(['devices']).split(/\r?\n/);
  requireMatch(devices.some(line => line.trim() === serial + '\tdevice'), 'Requested device is absent or unauthorized.');
  const adb = args => execute(['-s', serial, ...args]);
  const devPath = deviceApkPath(adb(['shell', 'pm', 'path', '--user', '0', artifact.packageId]));
  installedHash(adb(['shell', 'sha256sum', devPath]), artifact.apkSha256);
  const foreground = adb(['shell', 'dumpsys', 'activity', 'activities']);
  const top = foreground.split(/\r?\n/).filter(line => /\btopResumedActivity\s*[:=]/.test(line));
  const resumed = top.length ? top : foreground.split(/\r?\n/).filter(line => /\bmResumedActivity\s*[:=]/.test(line));
  const activities = new Set(resumed.map(line => line.match(/\bu\d+\s+[^\s/]+\/[^\s}]+/)?.[0]));
  const active = [...activities][0];
  requireMatch(activities.size === 1 && active?.startsWith('u0 ' + artifact.packageId + '/'),
    'The verified package is not the active user-0 app.');
  return { ...record, installedApkVerified: true, foregroundVerified: true,
    runtimeVerificationPending: 'Verify the in-app source badge, active OTA and actual API before the test.' };
}

function main([mode, stage, role, ...args]) {
  if (mode === 'record' && args.length === 4) {
    return makeRecord(stage, role, ...args, findTools());
  }
  if (mode === 'verify' && stage === 'release-production' && args.length === 4) {
    const [serial, recordPath, approvalPath, approvalDigest] = args;
    return verify(stage, role, serial, recordPath, findTools(), approvalPath, approvalDigest);
  }
  if (mode === 'verify' && stage !== 'release-production' && args.length === 2) {
    return verify(stage, role, ...args, findTools());
  }
  throw new Error('Use record <stage> <role> <apk> <commit|unknown> <server-environment> <provenance> or verify <stage> <role> <serial> <manifest.json> (production also requires <approved-reference.json> <trusted-reference-sha256>).');
}

function verifyIsolatedDevice(role, serial, recordPath, approval) {
  requireMatch(approval, 'Independent isolated APK approval is required.');
  verify('release-isolated', role, serial, recordPath, findTools(), undefined, undefined, approval);
}

function verifyStagingDevice(role, serial, recordPath, approval) {
  requireMatch(approval, 'Independent staging APK approval is required.');
  verify('release-staging', role, serial, recordPath, findTools(), undefined, undefined, approval);
}

module.exports = { verifyDevice, readApprovedReference, verifyIsolatedDevice, verifyStagingDevice };
if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)), null, 2)); }
  catch (error) {
    console.error('STOP:', error.message.split('\n')[0]);
    process.exitCode = 1;
  }
}
