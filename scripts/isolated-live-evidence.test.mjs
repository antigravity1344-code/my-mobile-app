import assert from 'node:assert/strict';
import test from 'node:test';
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildStagingHostEvidence,
  parseStagingHostEvidenceJson,
  resolveStagingEvidenceBashPath,
  runStagingHostEvidenceRemoteBash,
  stagingHostEvidenceChallengeProof,
  validateIsolatedStagingHostEvidence,
  validateStagingHostEvidenceCollection,
} from './isolated-live-evidence.mjs';

const code = 'a'.repeat(40);
const challenge = 'b'.repeat(64);

function writeNsLink(root, pid, kind, target) {
  const dir = join(root, 'proc', pid, 'ns');
  mkdirSync(dir, { recursive: true });
  const link = join(dir, kind);
  try {
    symlinkSync(target, link);
  } catch {
    writeFileSync(link, target + '\n');
  }
}

function writeFixture(root, {
  extraFd, secretEnv, sharedNetNs, stagingCryptoKey, netEstablished, ssToolFails, incompleteStagingSettings,
} = {}) {
  const pid = '42';
  mkdirSync(join(root, 'bin'), { recursive: true });
  writeFileSync(join(root, 'bin', 'nsenter'), `#!/bin/sh
while [ "$1" != "" ]; do
  case "$1" in
    -t) shift 2;;
    -n) shift; break;;
    *) shift;;
  esac
done
case "$1" in
  ss)
    ss_path="\${PKSHO_EVIDENCE_FIXTURE_ROOT}/proc/${pid}/net/ss-established"
    if [ "\${PKSHO_EVIDENCE_FIXTURE_SS_FAIL:-}" = "1" ]; then
      echo "ss inspection failed" >&2
      exit 1
    fi
    if [ -f "$ss_path" ]; then cat "$ss_path"; fi
    exit 0
    ;;
esac
if [ "$1" = "sh" ] && [ "$2" = "-c" ]; then
  case "$3" in
    *ss*)
      ss_path="\${PKSHO_EVIDENCE_FIXTURE_ROOT}/proc/${pid}/net/ss-established"
      if [ -f "$ss_path" ]; then cat "$ss_path"; fi
      exit 0
      ;;
  esac
fi
exec "$@"
`, { encoding: 'utf8' });
  chmodSync(join(root, 'bin', 'nsenter'), 0o755);

  mkdirSync(join(root, 'systemd'), { recursive: true });
  writeFileSync(join(root, 'systemd', 'main-pid'), pid + '\n');
  if (ssToolFails) {
    writeFileSync(join(root, 'fixture-ss-fail'), '1\n');
  }
  mkdirSync(join(root, 'proc', pid, 'fd'), { recursive: true });
  mkdirSync(join(root, 'proc', 'sys', 'kernel', 'random'), { recursive: true });
  mkdirSync(join(root, 'admin'), { recursive: true });
  mkdirSync(join(root, 'var', 'lib', 'paksho-staging', 'data'), { recursive: true });
  mkdirSync(join(root, 'proc', pid, 'root', 'var', 'lib', 'paksho-staging', 'data'), { recursive: true });

  writeFileSync(join(root, 'proc', 'sys', 'kernel', 'random', 'boot_id'), 'fixture-boot-id\n');
  writeFileSync(join(root, 'proc', pid, 'stat'),
    `${pid} (node) S 1 ${pid} ${pid} 0 -1 4194304 0 0 0 0 1 0 0 20 0 1 0 54321 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n`);

  const sqliteRoot = join(root, 'proc', pid, 'root', 'var', 'lib', 'paksho-staging', 'data', 'paksho.sqlite');
  writeFileSync(sqliteRoot, 'sqlite');
  const fd7 = join(root, 'proc', pid, 'fd', '7');
  const posixSqliteRoot = sqliteRoot.replaceAll('\\', '/');
  try {
    symlinkSync(posixSqliteRoot, fd7);
  } catch {
    writeFileSync(fd7, posixSqliteRoot + '\n');
  }

  if (extraFd) {
    const fd8 = join(root, 'proc', pid, 'fd', '8');
    writeFileSync(fd8, extraFd + '\n');
  }

  writeNsLink(root, '1', 'mnt', 'mnt:[4026531840]');
  writeNsLink(root, '1', 'net', 'net:[4026531841]');
  writeNsLink(root, pid, 'mnt', 'mnt:[4026532186]');
  writeNsLink(root, pid, 'net', sharedNetNs ? 'net:[4026531841]' : 'net:[4026532187]');

  const env = {
    PAKSHO_BIND_HOST: '127.0.0.1',
    PORT: '4005',
    PAKSHO_SMS_MODE: 'fake',
    PAKSHO_SQLITE_PATH: '/var/lib/paksho-staging/data/paksho.sqlite',
    PAKSHO_TARIFF_FILE: incompleteStagingSettings ? '/var/lib/paksho/tariff.json' : '/var/lib/paksho-staging/tariff.json',
    PAKSHO_QUOTE_SECRET: incompleteStagingSettings ? '' : 'staging-quote-secret',
    PAKSHO_ADMIN_PASSWORD: incompleteStagingSettings ? '' : 'staging-admin-secret',
    ...(stagingCryptoKey ? { PAKSHO_DATA_ENCRYPTION_KEY: 'staging-only-material' } : {
      PAKSHO_DATA_ENCRYPTION_KEY: incompleteStagingSettings ? '' : 'staging-encryption-secret',
    }),
    ...(secretEnv ? { KAVENEGAR_API_KEY: 'present-but-not-logged' } : {}),
  };
  writeFileSync(join(root, 'proc', pid, 'environ'),
    Object.entries(env).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');

  mkdirSync(join(root, 'proc', pid, 'net'), { recursive: true });
  writeFileSync(join(root, 'proc', pid, 'net', 'ss-established'),
    netEstablished ? '203.0.113.9 443\n' : '\n');

  writeFileSync(join(root, 'admin', 'admin.html'),
    `<script>const sourceIdentity = {"commit":"${code}","dirty":false};</script>\n`);
}

const bash = resolveStagingEvidenceBashPath();
const bashTests = bash ? test : test.skip;

bashTests('staging host evidence bash emits kernel-verified JSON for a synthetic fixture', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root);
  const evidence = runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash });
  validateStagingHostEvidenceCollection(evidence, { challenge });
  assert.equal(evidence.stagingSecretIndependenceVerified, false);
  assert.equal(evidence.sqlite.namespace, 'mnt:[4026532186]');
  assert.equal(evidence.sqlite.fd, '7');
  assert.equal(evidence.bind, '127.0.0.1:4005');
  assert.equal(evidence.challengeProof, stagingHostEvidenceChallengeProof(evidence, challenge));
});

bashTests('staging-only data encryption key does not count as production material', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { stagingCryptoKey: true });
  const evidence = runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash });
  validateStagingHostEvidenceCollection(evidence, { challenge });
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

bashTests('staging host evidence bash stops when mount or network namespaces match the host', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { sharedNetNs: true });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash }),
    /namespace is not independent/);
});

bashTests('staging host evidence bash stops on established non-loopback sessions', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { netEstablished: true });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash }),
    /Production file or network access/);
});

bashTests('staging host evidence bash stops when ss inspection fails', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { ssToolFails: true });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash, ssToolFails: true }),
    /Could not inspect staging network sessions/);
});

bashTests('staging host evidence bash stops when effective staging settings are incomplete', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root, { incompleteStagingSettings: true });
  assert.throws(() => runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash }),
    /Staging effective settings were not verified/);
});

bashTests('validateIsolatedStagingHostEvidence rejects SSH collection without deployment secret attestation', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root);
  const evidence = runStagingHostEvidenceRemoteBash(challenge, { fixtureRoot: root, bash });
  assert.throws(() => validateIsolatedStagingHostEvidence(evidence, { challenge }),
    /not verified at deployment/);
});

bashTests('staging host evidence bash rejects an invalid checkpoint challenge', () => {
  const root = mkdtempSync(join(tmpdir(), 'paksho-staging-evidence-'));
  writeFixture(root);
  assert.throws(() => runStagingHostEvidenceRemoteBash('not-a-challenge', { fixtureRoot: root, bash }),
    /challenge|Staging host evidence/);
});

bashTests('parseStagingHostEvidenceJson rejects stderr-like isolation regressions', () => {
  assert.throws(() => parseStagingHostEvidenceJson(JSON.stringify({
    independentDatabase: false,
    productionFileAccess: false,
    productionNetworkAccess: false,
    realKeysPresent: false,
    operationalIsolationVerified: true,
    stagingEffectiveSettingsVerified: true,
    stagingSecretIndependenceVerified: false,
  })), /unverified isolation state/);
  assert.throws(() => parseStagingHostEvidenceJson(JSON.stringify({
    independentDatabase: true,
    productionFileAccess: false,
    productionNetworkAccess: false,
    realKeysPresent: false,
    operationalIsolationVerified: false,
    stagingEffectiveSettingsVerified: true,
    stagingSecretIndependenceVerified: false,
  })), /unverified isolation state/);
  assert.throws(() => parseStagingHostEvidenceJson(JSON.stringify({
    independentDatabase: true,
    productionFileAccess: false,
    productionNetworkAccess: false,
    realKeysPresent: false,
    operationalIsolationVerified: true,
    stagingEffectiveSettingsVerified: true,
    stagingSecretIndependenceVerified: true,
  })), /unverified isolation state/);
});

test('buildStagingHostEvidence remains compatible with validator challenge proofs', () => {
  const evidence = buildStagingHostEvidence({
    pid: '42', instance: 'fixture-boot-id:54321', commit: code, dirty: false,
    bind: '127.0.0.1:4005', sms: 'fake', independentDatabase: true,
    productionFileAccess: false, productionNetworkAccess: false, realKeysPresent: false,
    operationalIsolationVerified: true, stagingEffectiveSettingsVerified: true,
    stagingSecretIndependenceVerified: true,
    sqlite: { namespace: 'mnt:[4026532186]', inode: '7', fd: '7', path: '/var/lib/paksho-staging/data/paksho.sqlite' },
  }, challenge, { capturedAt: Date.now() });
  validateIsolatedStagingHostEvidence(evidence, { challenge });
});