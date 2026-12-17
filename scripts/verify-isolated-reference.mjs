import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stdin, stderr } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { readApprovedReference, verifyIsolatedDevice } from './device-version.cjs';

import { collectRuntimeBadge, inspectIsolatedListener } from './isolated-live-evidence.mjs';

const roles = ['customer', 'worker'];
const runtime = '1.1.0-isolated-ota-20261213';
const channel = 'isolated-ota-20261213';
const api = 'http://127.0.0.1:4000/api';
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const commit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const screenNames = ['customerBooking', 'customerMap', 'workerOrder', 'workerMap', 'workerDocuments'];
const serverFields = ['commit', 'bind', 'sms', 'mapAvailable', 'fixtureSha256', 'tariffSha256',
  'tileManifestSha256', 'addressIndexSha256'];

export function validateIsolatedEvidence(approved, observed) {
  const errors = [];
  if (approved?.kind !== 'paksho-approved-isolated-v2' || approved.status !== 'approved' || !commit(approved.code)) {
    errors.push('Approved isolated reference and full source commit are required');
  }
  if (observed?.kind !== 'paksho-observed-isolated-v2' || approved?.code !== observed.code) {
    errors.push('Observed source commit mismatch');
  }

  for (const role of roles) {
    const target = approved?.apps?.[role];
    const actual = observed?.apps?.[role];
    if (target?.packageId !== 'com.paksho.' + role + '.isolatedrelease' || !sha(target?.apkSha256) ||
        !sha(target?.signerSha256) || typeof target?.versionCode !== 'string' || !/^\d+$/.test(target.versionCode) ||
        typeof target?.versionName !== 'string' || !target.versionName.trim() ||
        target?.runtime !== runtime || target?.channel !== channel || target?.api !== api ||
        target?.bundleCommit !== approved?.code ||
        !(target?.bundleSource === 'ota' && uuid(target.updateId) ||
          target?.bundleSource === 'embedded' && target.updateId === null)) {
      errors.push(role + ' approved app identity is incomplete or inconsistent');
    }
    for (const field of ['packageId', 'runtime', 'channel', 'api', 'bundleSource', 'bundleCommit', 'updateId']) {
      if (!actual || actual[field] !== target?.[field]) errors.push(role + ' observed mismatch: ' + field);
    }
  }

  const server = approved?.server;
  if (!commit(server?.commit) || server?.bind !== '127.0.0.1:4005' ||
      server?.sms !== 'fake' || server?.mapAvailable !== true ||
      !serverFields.slice(4).every(field => sha(server?.[field]))) errors.push('Approved isolated server reference');
  for (const field of serverFields) {
    if (!observed?.server || server?.[field] !== observed.server[field]) errors.push('Observed server mismatch: ' + field);
  }
  for (const check of ['knownOrder', 'hostHttp', 'deviceHttp',
    'customerMap', 'workerMap', 'gps', 'addressSearch']) {
    if (observed?.checks?.[check] !== true) errors.push('Missing live evidence: ' + check);
  }
  for (const screen of screenNames) {
    const expected = approved?.screens?.[screen];
    if (!sha(expected) || expected !== observed?.screens?.[screen]) errors.push('Unverified screenshot: ' + screen);
  }
  if (errors.length) throw Error(errors.join('\n'));
}

export async function verifyIsolatedAcceptance(approved, observed, serial, recordPaths, confirmForeground,
  { verifyDevice = verifyIsolatedDevice, readRuntime = collectRuntimeBadge, readListener = inspectIsolatedListener,
    requestReceipt, now = Date.now } = {}) {
  validateIsolatedEvidence(approved, observed);
  const listener = await readListener();
  if (listener.commit !== approved.server.commit) throw Error('Live isolated server source mismatch.');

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
  }

  const after = await readListener();
  if (after.pid !== listener.pid || after.commit !== listener.commit) throw Error('Isolated server changed during verification.');

}

async function main(args) {
  if (args.length !== 6) {
    throw Error('Use <approved.json> <trusted-reference-sha256> <observed.json> <adb-serial> <customer-archive.json> <worker-archive.json>');
  }
  if (!stdin.isTTY) throw Error('An interactive terminal is required to observe each foreground app.');
  const [approvedPath, digest, observedPath, serial, customer, worker] = args;
  const approved = readApprovedReference(readFileSync(approvedPath), digest);
  const observed = JSON.parse(readFileSync(observedPath, 'utf8').replace(/^\uFEFF/, ''));
  const prompt = createInterface({ input: stdin, output: stderr });
  try {
    await verifyIsolatedAcceptance(approved, observed, serial, { customer, worker }, async role => {
      await prompt.question('Bring the isolated ' + role + ' app to the foreground and expand its version badge, then press Enter. ');
    }, {
      requestReceipt: async (role, nonce) => {
        await prompt.question('Paste ' + nonce + ' into the ' + role +
          ' app, request the QA receipt, then press Enter. ');
      },
    });
    console.log('Both isolated apps returned current authenticated receipts from the verified listener.');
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
