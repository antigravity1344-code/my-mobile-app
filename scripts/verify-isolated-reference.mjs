import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const [, , approvedPath, observedPath] = process.argv;
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const sha = value => /^[a-f0-9]{64}$/.test(value ?? '');
const commit = value => /^[a-f0-9]{40}$/.test(value ?? '');
const uuid = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value ?? '');
const screenNames = ['customerBooking', 'customerMap', 'workerOrder', 'workerMap', 'workerDocuments'];
const roles = ['customer', 'worker'];
try {
  const approved = read(approvedPath);
  const observed = read(observedPath);
  const errors = [];
  if (approved.status !== 'approved' || !commit(approved.code)) errors.push('Approved source commit');
  if (approved.code !== observed.code) errors.push('Source commit mismatch');
  for (const role of roles) {
    const target = approved.apps?.[role];
    const expectedPackage = 'com.paksho.' + role + '.isolatedrelease';
    if (target?.package !== expectedPackage || !sha(target?.apkSha256) ||
        !sha(target?.signerSha256) || !commit(target?.otaCommit) ||
        !uuid(target?.updateId) || !target?.runtime || !target?.channel ||
        target?.api !== 'http://127.0.0.1:4000/api') errors.push(role + ' reference identity');
    if (!isDeepStrictEqual(target, observed.apps?.[role])) errors.push(role + ' runtime mismatch');
  }
  const server = approved.server;
  if (!commit(server?.commit) || server?.bind !== '127.0.0.1:4005' ||
      server?.sms !== 'fake' || server?.mapAvailable !== true ||
      !sha(server?.fixtureSha256) || !sha(server?.tariffSha256) ||
      !sha(server?.tileManifestSha256) || !sha(server?.addressIndexSha256)) errors.push('Server reference');
  if (!isDeepStrictEqual(server, observed.server)) errors.push('Server or fixture mismatch');
  const observations = observed.checks;
  for (const check of ['knownOrder', 'hostHttp', 'deviceHttp', 'customerMap', 'workerMap', 'gps', 'addressSearch']) {
    if (observations?.[check] !== true) errors.push('Missing live evidence: ' + check);
  }
  for (const screen of screenNames) {
    const expected = approved.screens?.[screen];
    if (!sha(expected) || expected !== observed.screens?.[screen]) errors.push('Unverified screenshot: ' + screen);
  }
  if (errors.length) throw Error(errors.join('\n'));
  console.log('Isolated Paksho reference matches the supplied runtime evidence.');
} catch (error) {
  console.error('Paksho reference gate blocked acceptance:\n' + (error.code ?? error.message));
  process.exitCode = 1;
}
