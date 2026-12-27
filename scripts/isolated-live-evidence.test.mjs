import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildStagingHostEvidence,
  resolveStagingEvidenceBashPath,
  runStagingHostEvidenceRemoteBash,
  stagingHostEvidenceChallengeProof,
  validateIsolatedStagingHostEvidence,
} from './isolated-live-evidence.mjs';

const code = 'a'.repeat(40);
const challenge = 'b'.repeat(64);

function writeFixture(root, { extraFd, secretEnv, netBad } = {}) {
  const pid = '42';
  mkdirSync(join(root, 'systemd'), { recursive: true });
  writeFileSync(join(root, 'systemd', 'main-pid'), pid + '\n');
  mkdirSync(join(root, 'proc', pid, 'fd'), { recursive: true });
  mkdirSync(join(root, 'proc', pid, 'ns'), { recursive: true });
  mkdirSync(join(root, 'proc', 'sys', 'kernel', 'random'), { recursive: true });
  mkdirSync(join(root, 'admin'), { recursive: true });
  mkdirSync(join(root, 'var', 'lib', 'paksho-staging', 'data'), { recursive: true });

  writeFileSync(join(root, 'proc', 'sys', 'kernel', 'random', 'boot_id'), 'fixture-boot-id\n');
  writeFileSync(join(root, 'proc', pid, 'ns', 'mnt'), 'mnt:[4026532186]\n');
  writeFileSync(join(root, 'proc', pid, 'stat'),
    `${pid} (node) S 1 ${pid} ${pid} 0 -1 4194304 0 0 0 0 1 0 0 20 0 1 0 54321 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n`);

  const sqlite = join(root, 'var', 'lib', 'paksho-staging', 'data', 'paksho.sqlite');
  writeFileSync(sqlite, '');
  writeFileSync(join(root, 'proc', pid, 'fd', '7'), '/var/lib/paksho-staging/data/paksho.sqlite\n');

  if (extraFd) {
    writeFileSync(join(root, 'proc', pid, 'fd', '8'), extraFd + '\n');
  }

  const env = {
    PAKSHO_BIND_HOST: '127.0.0.1',
    PORT: '4005',
    PAKSHO_SMS_MODE: 'fake',
    ...(secretEnv ? { KAVENEGAR_API_KEY: 'present-but-not-logged' } : {}),
  };
  writeFileSync(join(root, 'proc', pid, 'environ'),
    Object.entries(env).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');

  mkdirSync(join(root, 'proc', pid, 'net'), { recursive: true });
  writeFileSync(join(root, 'proc', pid, 'net', 'tcp-markers'), netBad ? 'established-outside-loopback\n' : 'ok\n');

  writeFileSync(join(root, 'admin', 'admin.html'),
    `<script>const sourceIdentity = {"commit":"${code}","dirty":false};</script>\n`);
}

const bash = resolveStagingEvidenceBashPath();
const bashTests = bash ? test : test.skip;

bashTests('staging host evidence bash emits kernel-verified JSON for a synthetic fixture', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root);
  const raw = runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash });
  const evidence = JSON.parse(raw);
  validateIsolatedStagingHostEvidence(evidence, { challenge });
  assert.equal(evidence.sqlite.namespace, 'mnt:[4026532186]');
  assert.equal(evidence.sqlite.fd, '7');
  assert.equal(evidence.bind, '127.0.0.1:4005');
  assert.equal(evidence.sms, 'fake');
  assert.equal(evidence.challengeProof, stagingHostEvidenceChallengeProof(evidence, challenge));
  assert.equal(evidence.productionFileAccess, false);
  assert.equal(evidence.productionNetworkAccess, false);
  assert.equal(evidence.realKeysPresent, false);
});

bashTests('staging host evidence bash stops on production file access in the fixture', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { extraFd: '/var/lib/paksho/data/paksho.sqlite' });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash }),
    /Production file or network access/);
});

bashTests('staging host evidence bash stops when real keys are present in the fixture environ', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { secretEnv: true });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash }),
    /Real operational keys/);
});

bashTests('staging host evidence bash stops on outside-loopback network markers', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { netBad: true });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash }),
    /Production file or network access/);
});

bashTests('staging host evidence bash rejects an invalid checkpoint challenge', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root);
  assert.throws(() => runStagingHostEvidenceRemoteBash('not-a-challenge', { fixtureRoot: root, bash }),
    /challenge|Staging host evidence/);
});

test('buildStagingHostEvidence remains compatible with validator challenge proofs', () => {
  const evidence = buildStagingHostEvidence({
    pid: '42', instance: 'fixture-boot-id:54321', commit: code, dirty: false,
    bind: '127.0.0.1:4005', sms: 'fake', independentDatabase: true,
    productionFileAccess: false, productionNetworkAccess: false, realKeysPresent: false,
    sqlite: { namespace: 'mnt:[4026532186]', inode: '7', fd: '7', path: '/var/lib/paksho-staging/data/paksho.sqlite' },
  }, challenge, { capturedAt: Date.now() });
  validateIsolatedStagingHostEvidence(evidence, { challenge });
});