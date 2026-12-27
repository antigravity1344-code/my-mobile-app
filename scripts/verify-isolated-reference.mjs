import { createHash, randomBytes } from 'node:crypto';
import { verifyBuildAttestation } from './build-fixed-reference.mjs';
import { readFileSync, writeFileSync, openSync, closeSync, readSync, fstatSync, existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { stdin, stderr } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { readApprovedReference, verifyIsolatedDevice, verifyStagingDevice } from './device-version.cjs';

import { collectRuntimeBadge, createFreshStagingHostEvidenceCollector, inspectIsolatedListener,
  inspectIsolatedStagingTarget, isolatedStagingApi, validateIsolatedStagingHostEvidence } from './isolated-live-evidence.mjs';

const roles = ['customer', 'worker'];
const runtime = '1.1.0-isolated-ota-20261213';
const channel = 'isolated-ota-20261213';
const api = 'http://127.0.0.1:4000/api';
const stagingRuntime = '1.1.0';
const stagingChannel = 'staging';
const stagingSqliteFields = ['sqliteNamespace', 'sqliteInode', 'sqliteFd', 'sqlitePath'];
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const commit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const screenNames = ['customerBooking', 'customerMap', 'workerOrder', 'workerMap', 'workerDocuments', 'workerBank', 'workerActualHours'];
const serverFields = ['commit', 'bind', 'sms', 'mapAvailable', 'fixtureSha256', 'tariffSha256',
  'tileManifestSha256', 'addressIndexSha256'];

function validateApprovedIdentity(approved) {
  const errors = [];
  if (approved?.kind !== 'paksho-approved-isolated-v2' || approved.status !== 'approved' || !commit(approved.code)) {
    errors.push('Approved isolated reference and full source commit are required');
  }
  for (const role of roles) {
    const target = approved?.apps?.[role];
    if (target?.packageId !== 'com.paksho.' + role + '.isolatedrelease' || !sha(target?.apkSha256) ||
        !sha(target?.signerSha256) || typeof target?.versionCode !== 'string' || !/^\d+$/.test(target.versionCode) ||
        typeof target?.versionName !== 'string' || !target.versionName.trim() ||
        target?.runtime !== runtime || target?.channel !== channel || target?.api !== api ||
        target?.bundleCommit !== approved?.code ||
        !(target?.bundleSource === 'ota' && uuid(target.updateId) ||
          target?.bundleSource === 'embedded' && target.updateId === null)) {
      errors.push(role + ' approved app identity is incomplete or inconsistent');
    }
  }
  const server = approved?.server;
  if (!commit(server?.commit) || server?.bind !== '127.0.0.1:4005' || server?.sms !== 'fake') {
    errors.push('Approved isolated server identity is required');
  }
  if (errors.length) throw Error(errors.join('\n'));
}

export function validateApprovedIsolatedStaging(approved) {
  const errors = [];
  if (approved?.kind !== 'paksho-approved-isolated-staging-v1' || approved.status !== 'approved' || !commit(approved.code)) {
    errors.push('Approved isolated staging reference and full source commit are required');
  }
  for (const role of roles) {
    const target = approved?.apps?.[role];
    if (target?.packageId !== 'com.paksho.' + role || !sha(target?.apkSha256) ||
        !sha(target?.signerSha256) || typeof target?.versionCode !== 'string' || !/^\d+$/.test(target.versionCode) ||
        typeof target?.versionName !== 'string' || !target.versionName.trim() ||
        target?.runtime !== stagingRuntime || target?.channel !== stagingChannel || target?.api !== isolatedStagingApi ||
        target?.bundleCommit !== approved?.code ||
        !(target?.bundleSource === 'ota' && uuid(target.updateId) ||
          target?.bundleSource === 'embedded' && target.updateId === null)) {
      errors.push(role + ' approved staging app identity is incomplete or inconsistent');
    }
  }
  const server = approved?.server;
  if (!commit(server?.commit) || server?.bind !== '127.0.0.1:4005' || server?.sms !== 'fake' ||
      server?.independentDatabase !== true || typeof server?.sqliteNamespace !== 'string' || !server.sqliteNamespace.trim() ||
      !/^[1-9]\d*$/.test(String(server?.sqliteInode ?? '')) || !/^\d+$/.test(String(server?.sqliteFd ?? '')) ||
      typeof server?.sqlitePath !== 'string' || !server.sqlitePath.startsWith('/var/lib/paksho-staging/')) {
    errors.push('Approved isolated staging server, PID namespace and independent SQLite identity are required');
  }
  if (server?.mapAvailable !== true || !serverFields.slice(4).every(field => sha(server[field]))) {
    errors.push('Approved isolated staging functional reference');
  }
  if (!sha(server?.stagingDeploymentEvidenceSha256)) {
    errors.push('Approved isolated staging deployment evidence SHA-256 is required');
  }
  if (errors.length) throw Error(errors.join('\n'));
}

function stagingSqliteIdentity(source) {
  return {
    namespace: String(source?.sqliteNamespace ?? source?.sqlite?.namespace ?? ''),
    inode: String(source?.sqliteInode ?? source?.sqlite?.inode ?? ''),
    fd: String(source?.sqliteFd ?? source?.sqlite?.fd ?? ''),
    path: source?.sqlitePath ?? source?.sqlite?.path ?? '',
  };
}

export function readStagingDeploymentEvidence(bytes, approved) {
  validateApprovedIsolatedStaging(approved);
  return readApprovedReference(bytes, approved.server.stagingDeploymentEvidenceSha256);
}

export function assertStagingDeploymentAndHostEvidence(approved, hostEvidence, deploymentBytes,
  { challenge, now = Date.now } = {}) {
  if (!Buffer.isBuffer(deploymentBytes) && typeof deploymentBytes !== 'string') {
    throw Error('Staging deployment evidence is required for acceptance.');
  }
  const buffer = Buffer.isBuffer(deploymentBytes) ? deploymentBytes : Buffer.from(deploymentBytes);
  const deployment = readStagingDeploymentEvidence(buffer, approved);
  if (Object.hasOwn(deployment, 'referenceDigest')) {
    throw Error('Staging deployment evidence must not depend on the approved reference digest.');
  }
  if (deployment.kind !== 'paksho-staging-deployment-evidence-v1') {
    throw Error('Staging deployment evidence kind is invalid.');
  }
  if (deployment.code !== approved.code || deployment.commit !== approved.server.commit) {
    throw Error('Staging deployment evidence source commit mismatch.');
  }
  if (deployment.bind !== approved.server.bind || deployment.sms !== approved.server.sms ||
      hostEvidence.bind !== deployment.bind || hostEvidence.sms !== deployment.sms ||
      hostEvidence.commit !== deployment.commit) {
    throw Error('Staging deployment evidence live server identity mismatch.');
  }
  const deployedPid = String(deployment.pid ?? '');
  if (!/^[1-9]\d*$/.test(deployedPid)) {
    throw Error('Staging deployment evidence must record the verified server PID.');
  }
  if (typeof deployment.instance !== 'string' || !deployment.instance.trim()) {
    throw Error('Staging deployment evidence must record the service instance and its start time.');
  }
  if (!Number.isSafeInteger(deployment.capturedAt) || deployment.capturedAt < 1) {
    throw Error('Staging deployment evidence must record a valid capturedAt timestamp.');
  }
  if (deployment.capturedAt > now()) {
    throw Error('Staging deployment evidence timestamp is in the future.');
  }
  if (String(hostEvidence.pid ?? '') !== deployedPid || hostEvidence.instance !== deployment.instance) {
    throw Error('Staging deployment evidence PID or service start time does not match the live server; collect fresh evidence after any restart.');
  }
  const approvedSqlite = stagingSqliteIdentity(approved.server);
  const deployedSqlite = stagingSqliteIdentity(deployment);
  const liveSqlite = stagingSqliteIdentity(hostEvidence);
  for (const field of ['namespace', 'inode', 'fd', 'path']) {
    if (approvedSqlite[field] !== deployedSqlite[field] || liveSqlite[field] !== deployedSqlite[field]) {
      throw Error('Staging deployment evidence database identity mismatch: ' + field);
    }
  }
  if (deployment.independentDatabase !== true || deployment.operationalIsolationVerified !== true ||
      deployment.stagingEffectiveSettingsVerified !== true ||
      deployment.productionFileAccess !== false || deployment.productionNetworkAccess !== false ||
      deployment.realKeysPresent !== false) {
    throw Error('Staging deployment isolation conditions were not verified.');
  }
  if (hostEvidence.independentDatabase !== true || hostEvidence.operationalIsolationVerified !== true ||
      hostEvidence.stagingEffectiveSettingsVerified !== true ||
      hostEvidence.productionFileAccess !== false || hostEvidence.productionNetworkAccess !== false ||
      hostEvidence.realKeysPresent !== false) {
    throw Error('Live staging isolation conditions do not match deployment evidence.');
  }
  if (deployment.stagingSecretIndependenceVerified !== true) {
    throw Error('Staging secret independence was not verified at deployment.');
  }
  validateIsolatedStagingHostEvidence({
    ...hostEvidence,
    stagingSecretIndependenceVerified: true,
  }, challenge ? { challenge } : {});
}

export function validateIsolatedStagingEvidence(approved, observed) {
  validateApprovedIsolatedStaging(approved);
  const errors = [];
  if (observed?.kind !== 'paksho-observed-isolated-staging-v1' || approved.code !== observed.code) {
    errors.push('Observed staging source commit mismatch');
  }

  for (const role of roles) {
    const target = approved.apps[role];
    const actual = observed?.apps?.[role];
    for (const field of ['packageId', 'runtime', 'channel', 'api', 'bundleSource', 'bundleCommit', 'updateId']) {
      if (!actual || actual[field] !== target[field]) errors.push(role + ' observed staging mismatch: ' + field);
    }
  }

  const server = approved.server;
  for (const field of serverFields) {
    if (!observed?.server || server[field] !== observed.server[field]) errors.push('Observed staging server mismatch: ' + field);
  }
  for (const field of stagingSqliteFields) {
    if (!observed?.server || String(server[field]) !== String(observed.server[field])) {
      errors.push('Observed staging database mismatch: ' + field);
    }
  }
  for (const check of ['knownOrder', 'hostHttp', 'deviceHttp', 'customerMap', 'workerMap', 'gps', 'addressSearch',
    'addressSaved', 'existingCashOrderContinued']) {
    if (observed?.checks?.[check] !== true) errors.push('Missing live staging evidence: ' + check);
  }
  for (const screen of screenNames) {
    const expected = approved.screens?.[screen];
    if (!sha(expected) || expected !== observed?.screens?.[screen]) errors.push('Unverified staging screenshot: ' + screen);
  }
  if (errors.length) throw Error(errors.join('\n'));
}

function buildStagingHostCollector(stagingSshTarget, options = {}) {
  if (typeof stagingSshTarget === 'string' && stagingSshTarget.trim()) {
    if (!stagingSshTarget.includes('@')) {
      throw Error('Staging host evidence must be collected over SSH as user@host; static JSON files are not accepted.');
    }
    return createFreshStagingHostEvidenceCollector(stagingSshTarget, {
      request: options.stagingRequest,
      sshExecute: options.stagingSshExecute,
      onBeforeCollect: options.onBeforeStagingHostEvidenceRead,
      maxAgeMs: options.stagingHostEvidenceMaxAgeMs,
      now: options.now,
      randomChallenge: options.stagingRandomChallenge,
    });
  }
  if (typeof options.collectStagingHostEvidence === 'function') return options.collectStagingHostEvidence;
  throw Error('Fresh independent staging host evidence is required for each checkpoint.');
}


export const fixedProductReference = '0aa04be1d1e0ce0e800e929475d8995fa72f4d31';

// This policy is opt-in for the immutable embedded candidate. Historic OTA
// acceptance is unchanged and cannot satisfy this reference-only path.
export function validateEmbeddedReference(approved) {
  validateApprovedIdentity(approved);
  if (approved.code !== fixedProductReference || approved.server.commit !== fixedProductReference)
    throw Error('Fixed product and server reference mismatch.');
  for (const role of roles) {
    if (approved.apps[role].bundleSource !== 'embedded' || approved.apps[role].updateId !== null)
      throw Error(role + ' must execute the approved embedded bundle, not OTA.');
  }
}

// Check the immutable input files, not a mutable live database. The live
// process-to-data binding remains a separate requirement at server launch.
export function verifyReferenceInputs(approved, paths) {
  validateEmbeddedReference(approved);
  for (const field of serverFields.slice(4)) {
    if (!sha(approved.server[field]) || typeof paths?.[field] !== 'string')
      throw Error('Missing approved reference input: ' + field);
    const path = paths[field];
    const file = createHash('sha256');
    const fd = openSync(path, 'r');
    try {
      if (!fstatSync(fd).isFile()) throw Error('Not a regular reference file: ' + field);
      const buffer = Buffer.alloc(1024 * 1024);
      let count;
      while ((count = readSync(fd, buffer, 0, buffer.length, null)) > 0) file.update(buffer.subarray(0, count));
    } finally { closeSync(fd); }
    if (file.digest('hex') !== approved.server[field]) throw Error('Reference input mismatch: ' + field);
  }
  for (const suffix of ['-wal', '-shm', '-journal']) {
    if (existsSync(paths.fixtureSha256 + suffix)) throw Error('Snapshot has SQLite sidecars; require an immutable standalone backup.');
  }
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const db = new DatabaseSync(paths.fixtureSha256, { readOnly: true });
  try {
    const result = db.prepare('PRAGMA quick_check').all();
    if (result.length !== 1 || result[0].quick_check !== 'ok') throw Error('Snapshot SQLite quick_check failed.');
  } finally { db.close(); }
}

export function validateIsolatedEvidence(approved, observed) {
  validateApprovedIdentity(approved);
  const errors = [];
  if (observed?.kind !== 'paksho-observed-isolated-v2' || approved.code !== observed.code) {
    errors.push('Observed source commit mismatch');
  }

  for (const role of roles) {
    const target = approved.apps[role];
    const actual = observed?.apps?.[role];
    for (const field of ['packageId', 'runtime', 'channel', 'api', 'bundleSource', 'bundleCommit', 'updateId']) {
      if (!actual || actual[field] !== target[field]) errors.push(role + ' observed mismatch: ' + field);
    }
  }

  const server = approved.server;
  if (server.mapAvailable !== true || !serverFields.slice(4).every(field => sha(server[field]))) {
    errors.push('Approved isolated functional reference');
  }
  for (const field of serverFields) {
    if (!observed?.server || server[field] !== observed.server[field]) errors.push('Observed server mismatch: ' + field);
  }
  for (const check of ['knownOrder', 'hostHttp', 'deviceHttp', 'customerMap', 'workerMap', 'gps', 'addressSearch',
    'addressSaved', 'existingCashOrderContinued']) {
    if (observed?.checks?.[check] !== true) errors.push('Missing live evidence: ' + check);
  }
  for (const screen of screenNames) {
    const expected = approved.screens?.[screen];
    if (!sha(expected) || expected !== observed?.screens?.[screen]) errors.push('Unverified screenshot: ' + screen);
  }
  if (errors.length) throw Error(errors.join('\n'));
}

function sameListener(left, right) {
  return left.pid === right.pid && left.instance === right.instance && left.commit === right.commit;
}

async function observeIdentity(approved, serial, recordPaths, confirmForeground,
  { verifyDevice = verifyIsolatedDevice, readRuntime = collectRuntimeBadge, readListener = inspectIsolatedListener,
    requestReceipt, now = Date.now, expectedListener } = {}) {
  const listener = await readListener();
  if (!listener.instance || listener.commit !== approved.server.commit) throw Error('Live isolated server source mismatch.');

  if (expectedListener && !sameListener(listener, expectedListener)) throw Error('Isolated server changed since stage one.');
  const apps = {};
  for (const role of roles) {
    await confirmForeground(role);
    const target = approved.apps[role];
    verifyDevice(role, serial, recordPaths[role], target);
    if (!requestReceipt) throw Error('A live connection receipt prompt is required.');
    const issued = now();
    const nonce = issued + '.' + randomBytes(16).toString('hex');
    await requestReceipt(role, nonce);
    const active = readRuntime(serial, target.packageId);
    for (const field of ['packageId', 'runtime', 'channel', 'bundleSource', 'bundleCommit', 'updateId']) {
      if (!active || active[field] !== target[field]) throw Error(role + ' live runtime mismatch: ' + field);
    }
    const expectedReceipt = 'PAKSHO-QA-RECEIPT ' + [nonce, role.toUpperCase(), listener.pid, listener.commit, target.api].join(' ');
    if (now() - issued >= 120000 || active.connectionReceipt !== expectedReceipt) {
      throw Error(role + ' live connection receipt is missing, expired or does not match this role and server.');
    }
    apps[role] = Object.fromEntries(
      ['packageId', 'apkSha256', 'signerSha256', 'runtime', 'channel', 'bundleSource', 'bundleCommit', 'updateId']
        .map(field => [field, target[field]]));
  }

  const after = await readListener();
  if (!sameListener(after, listener)) throw Error('Isolated server changed during verification.');
  return { listener, apps };
}

function sameStagingHost(left, right) {
  return sameListener(left, right) && isDeepStrictEqual(left.sqlite, right.sqlite);
}

async function observeStagingIdentity(approved, referenceDigest, serial, recordPaths, confirmForeground,
  { verifyDevice = verifyStagingDevice, readRuntime = collectRuntimeBadge, collectStagingHostEvidence,
    requestReceipt, now = Date.now, expectedListener, stagingDeploymentEvidenceBytes } = {}) {
  validateApprovedIsolatedStaging(approved);
  if (!sha(referenceDigest)) throw Error('Approved reference digest is required.');
  if (typeof collectStagingHostEvidence !== 'function') {
    throw Error('Fresh independent staging host evidence is required for each checkpoint.');
  }
  const listener = await collectStagingHostEvidence();
  assertStagingDeploymentAndHostEvidence(approved, listener, stagingDeploymentEvidenceBytes, {
    challenge: listener.evidenceChallenge, now,
  });
  if (!listener.instance || listener.commit !== approved.server.commit) throw Error('Live isolated staging server source mismatch.');
  for (const field of stagingSqliteFields) {
    const observed = field === 'sqliteNamespace' ? listener.sqlite?.namespace
      : field === 'sqliteInode' ? listener.sqlite?.inode
      : field === 'sqliteFd' ? listener.sqlite?.fd
      : listener.sqlite?.path;
    if (String(approved.server[field]) !== String(observed ?? '')) {
      throw Error('Live isolated staging database mismatch: ' + field);
    }
  }
  if (expectedListener && !sameStagingHost(listener, expectedListener)) {
    throw Error('Isolated staging server changed since stage one.');
  }
  const apps = {};
  for (const role of roles) {
    await confirmForeground(role);
    const target = approved.apps[role];
    verifyDevice(role, serial, recordPaths[role], target);
    if (!requestReceipt) throw Error('A live connection receipt prompt is required.');
    const issued = now();
    const nonce = issued + '.' + randomBytes(16).toString('hex');
    await requestReceipt(role, nonce);
    const active = readRuntime(serial, target.packageId);
    for (const field of ['packageId', 'runtime', 'channel', 'bundleSource', 'bundleCommit', 'updateId']) {
      if (!active || active[field] !== target[field]) throw Error(role + ' live runtime mismatch: ' + field);
    }
    const expectedReceipt = 'PAKSHO-QA-RECEIPT ' + [nonce, role.toUpperCase(), listener.pid, listener.commit, target.api].join(' ');
    if (now() - issued >= 120000 || active.connectionReceipt !== expectedReceipt) {
      throw Error(role + ' live connection receipt is missing, expired or does not match this role and server.');
    }
    apps[role] = Object.fromEntries(
      ['packageId', 'apkSha256', 'signerSha256', 'runtime', 'channel', 'bundleSource', 'bundleCommit', 'updateId']
        .map(field => [field, target[field]]));
  }

  const after = await collectStagingHostEvidence();
  assertStagingDeploymentAndHostEvidence(approved, after, stagingDeploymentEvidenceBytes, {
    challenge: after.evidenceChallenge, now,
  });
  if (!sameStagingHost(after, listener)) throw Error('Isolated staging server changed during verification.');
  return { listener, apps };
}

export async function beginIsolatedStagingAcceptance(approved, referenceDigest, serial, recordPaths, confirmForeground,
  stagingHostEvidencePath, options = {}) {
  validateApprovedIsolatedStaging(approved);
  if (!sha(referenceDigest)) throw Error('Approved reference digest is required.');
  const collectStagingHostEvidence = buildStagingHostCollector(stagingHostEvidencePath, options);
  const identity = await observeStagingIdentity(approved, referenceDigest, serial, recordPaths, confirmForeground,
    { ...options, collectStagingHostEvidence, stagingDeploymentEvidenceBytes: options.stagingDeploymentEvidenceBytes });
  return {
    kind: 'paksho-isolated-staging-start-v1', sessionId: randomBytes(32).toString('hex'),
    startedAt: (options.now ?? Date.now)(), referenceDigest, code: approved.code, serial, ...identity,
  };
}

export async function finishIsolatedStagingAcceptance(approved, referenceDigest, session, observed, serial,
  recordPaths, confirmForeground, stagingHostEvidencePath, options = {}) {
  validateIsolatedStagingEvidence(approved, observed);
  const now = (options.now ?? Date.now)();
  if (session?.kind !== 'paksho-isolated-staging-start-v1' || !sha(session.sessionId) ||
      !sha(referenceDigest) || session.referenceDigest !== referenceDigest || session.code !== approved.code ||
      session.serial !== serial || !session.listener?.instance ||
      observed?.sessionId !== session.sessionId || observed?.code !== approved.code ||
      !Number.isSafeInteger(session.startedAt) ||
      !Number.isSafeInteger(observed.capturedAt) || observed.capturedAt < session.startedAt || observed.capturedAt > now) {
    throw Error('Functional evidence is not bound to this stage-one session, device and time window.');
  }
  const collectStagingHostEvidence = buildStagingHostCollector(stagingHostEvidencePath, options);
  const current = await observeStagingIdentity(approved, referenceDigest, serial, recordPaths, confirmForeground,
    { ...options, collectStagingHostEvidence, expectedListener: session.listener,
      stagingDeploymentEvidenceBytes: options.stagingDeploymentEvidenceBytes });
  if (!isDeepStrictEqual(current.apps, session.apps)) throw Error('APK or runtime identity changed since stage one.');
}


export async function beginIsolatedAcceptance(approved, referenceDigest, serial, recordPaths, confirmForeground, options = {}) {
  validateApprovedIdentity(approved);
  if (!sha(referenceDigest)) throw Error('Approved reference digest is required.');
  const identity = await observeIdentity(approved, serial, recordPaths, confirmForeground, options);
  return {
    kind: 'paksho-isolated-start-v1', sessionId: randomBytes(32).toString('hex'),
    startedAt: (options.now ?? Date.now)(), referenceDigest, code: approved.code, serial, ...identity,
  };
}

export async function finishIsolatedAcceptance(approved, referenceDigest, session, observed, serial,
  recordPaths, confirmForeground, options = {}) {
  validateIsolatedEvidence(approved, observed);
  const now = (options.now ?? Date.now)();
  if (session?.kind !== 'paksho-isolated-start-v1' || !sha(session.sessionId) ||
      !sha(referenceDigest) || session.referenceDigest !== referenceDigest || session.code !== approved.code ||
      session.serial !== serial || !session.listener?.instance ||
      observed.sessionId !== session.sessionId || !Number.isSafeInteger(session.startedAt) ||
      !Number.isSafeInteger(observed.capturedAt) || observed.capturedAt < session.startedAt || observed.capturedAt > now) {
    throw Error('Functional evidence is not bound to this stage-one session, device and time window.');
  }
  const current = await observeIdentity(approved, serial, recordPaths, confirmForeground,
    { ...options, expectedListener: session.listener });
  if (!isDeepStrictEqual(current.apps, session.apps)) throw Error('APK or runtime identity changed since stage one.');
}

async function main([phase, approvedPath, digest, ...args]) {
  if (phase === 'preflight-reference') {
    if (args.length !== 4) throw Error('Use preflight-reference <approved.json> <trusted-reference-sha256> <snapshot> <tariff> <tile-manifest> <address-index>');
    const approved = readApprovedReference(readFileSync(approvedPath), digest);
    verifyReferenceInputs(approved, Object.fromEntries(serverFields.slice(4).map((field, i) => [field, args[i]])));
    console.log('Fixed embedded reference and immutable input hashes match; live server and APK acceptance remain pending.');
    return;
  }
  if (phase === 'start-staging' || phase === 'finish-staging') {
    const starting = phase === 'start-staging';
    const usage = 'Use start-staging <approved.json> <trusted-reference-sha256> <serial> <customer-archive.json> <worker-archive.json> <session.json> <staging-deployment-evidence.json> <staging-ssh-user@host>\n' +
      'or finish-staging <approved.json> <trusted-reference-sha256> <serial> <customer-archive.json> <worker-archive.json> <session.json> <stage-one-session-sha256> <observed.json> <staging-deployment-evidence.json> <staging-ssh-user@host>';
    if (args.length !== (starting ? 6 : 8)) throw Error(usage);
    const [serial, customer, worker, sessionPath] = args;
    const sessionDigest = starting ? undefined : args[4];
    const observedPath = starting ? undefined : args[5];
    const deploymentPath = starting ? args[4] : args[6];
    const stagingSshTarget = starting ? args[5] : args[7];
    const approved = readApprovedReference(readFileSync(approvedPath), digest);
    const stagingDeploymentEvidenceBytes = readFileSync(deploymentPath);
    if (!stdin.isTTY) throw Error('An interactive terminal is required to observe each foreground app.');
    const prompt = createInterface({ input: stdin, output: stderr });
    const recordPaths = { customer, worker };
    const foreground = async role => {
      await prompt.question('Bring the staging ' + role + ' app to the foreground and expand its version badge, then press Enter. ');
    };
    const options = {
      stagingDeploymentEvidenceBytes,
      requestReceipt: async (role, nonce) => {
        await prompt.question('Paste ' + nonce + ' into the ' + role + ' app, request the QA receipt, then press Enter. ');
      },
      onBeforeStagingHostEvidenceRead: async () => {
        await prompt.question('Collect fresh staging server and SQLite evidence over SSH for the next checkpoint, then press Enter. ');
      },
    };
    try {
      if (phase === 'start-staging') {
        const session = await beginIsolatedStagingAcceptance(approved, digest, serial, recordPaths, foreground,
          stagingSshTarget, options);
        const bytes = JSON.stringify(session, null, 2) + '\n';
        writeFileSync(sessionPath, bytes, { flag: 'wx', mode: 0o600 });
        console.log('Phone testing may start. Final staging acceptance is pending.');
        console.log('Session ID: ' + session.sessionId);
        console.log('Session SHA-256: ' + createHash('sha256').update(bytes).digest('hex'));
      } else {
        const session = readApprovedReference(readFileSync(sessionPath), sessionDigest);
        const observed = JSON.parse(readFileSync(observedPath, 'utf8').replace(/^\uFEFF/, ''));
        await finishIsolatedStagingAcceptance(approved, digest, session, observed, serial, recordPaths, foreground,
          stagingSshTarget, options);
        console.log('Both live staging identities and the submitted functional evidence match the stage-one session.');
      }
    } finally {
      prompt.close();
    }
    return;
  }
  const embedded = phase === 'start-reference' || phase === 'finish-reference';
  if (embedded) phase = phase.replace('-reference', '');
  // Embedded start/finish always require the immutable resource inputs as well.
  const inputPaths = embedded ? args.splice(-4) : [];
  const [serial, customer, worker, sessionPath, sessionDigest, observedPath, ...extra] = args;
  const usage = 'Use start <approved.json> <trusted-reference-sha256> <serial> <customer-archive.json> <worker-archive.json> <session.json>\n' +
    'or finish <approved.json> <trusted-reference-sha256> <serial> <customer-archive.json> <worker-archive.json> <session.json> <stage-one-session-sha256> <observed.json>';
  if (!sessionPath || extra.length || (phase === 'start' ? sessionDigest || observedPath :
    phase !== 'finish' || !sessionDigest || !observedPath)) throw Error(usage);
  const approved = readApprovedReference(readFileSync(approvedPath), digest);
  if (approved.code === fixedProductReference && !embedded) throw Error('Fixed candidate requires reference-only signed acceptance; legacy path blocked.');
  if (embedded) {
    if (inputPaths.length !== 4) throw Error('Embedded acceptance requires snapshot, tariff, tile manifest and address index paths.');
    verifyBuildAttestation(approved);
    verifyReferenceInputs(approved, Object.fromEntries(serverFields.slice(4).map((field, i) => [field, inputPaths[i]])));
  }
  if (!stdin.isTTY) throw Error('An interactive terminal is required to observe each foreground app.');
  const prompt = createInterface({ input: stdin, output: stderr });
  const recordPaths = { customer, worker };
  const foreground = async role => {
    await prompt.question('Bring the isolated ' + role + ' app to the foreground and expand its version badge, then press Enter. ');
  };
  const options = { requestReceipt: async (role, nonce) => {
    await prompt.question('Paste ' + nonce + ' into the ' + role + ' app, request the QA receipt, then press Enter. ');
  } };
  try {
    if (phase === 'start') {
      const session = await beginIsolatedAcceptance(approved, digest, serial, recordPaths, foreground, options);
      const bytes = JSON.stringify(session, null, 2) + '\n';
      writeFileSync(sessionPath, bytes, { flag: 'wx', mode: 0o600 });
      console.log('Phone testing may start. Final acceptance is pending.');
      console.log('Session ID: ' + session.sessionId);
      console.log('Session SHA-256: ' + createHash('sha256').update(bytes).digest('hex'));
    } else {
      const session = readApprovedReference(readFileSync(sessionPath), sessionDigest);
      const observed = JSON.parse(readFileSync(observedPath, 'utf8').replace(/^\uFEFF/, ''));
      await finishIsolatedAcceptance(approved, digest, session, observed, serial, recordPaths, foreground, options);
      console.log('Both live identities and the submitted functional evidence match the stage-one session.');
    }
  } finally {
    prompt.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error('Paksho isolated acceptance blocked:\n' + (error.code ?? error.message));
    process.exitCode = 1;
  }
}
