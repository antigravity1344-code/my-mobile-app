import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { delimiter as pathDelimiter, join } from 'node:path';

function run(exe, args) {
  try {
    return execFileSync(exe, args, {
      encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    // A failed device dump can contain private UI text. Do not echo it in the report.
    throw Error('Live collection command failed: ' + (args[0] === '-s' ? args[2] : exe));
  }
}

function getAdb() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
    join(process.env.USERPROFILE || '', 'Android', 'Sdk');
  return join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
}

function xmlText(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity.startsWith('#')) {
      const hex = entity[1].toLowerCase() === 'x';
      return String.fromCodePoint(parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[entity];
  });
}

export function parseRuntimeBadge(xml, packageId) {
  const details = [];
  const receipts = [];
  for (const [node] of xml.matchAll(/<node\b[^>]*>/g)) {
    if (node.match(/\bpackage="([^"]*)"/)?.[1] !== packageId) continue;
    const value = xmlText(node.match(/(?:^|\s)text="([^"]*)"/)?.[1] ?? '');
    if (value.startsWith('PAKSHO-QA-RECEIPT ')) receipts.push(value);
    if (value.startsWith('نسخه: ') && value.includes('\nOTA:')) details.push(value);
  }
  if (details.length !== 1) throw Error('A unique expanded runtime badge for the foreground package was not found.');

  const badge = details[0];
  const bundleCommit = badge.match(/^نسخه: ([a-f0-9]{40})$/m)?.[1];
  const mode = badge.match(/^OTA: (نسخهٔ داخل APK|به‌روزرسانی دریافت‌شده)$/m)?.[1];
  const runtime = badge.match(/^نسخهٔ پایه: (\S+)$/m)?.[1];
  const channel = badge.match(/^کانال: (\S+)$/m)?.[1];
  const updateId = badge.match(/^شناسهٔ به‌روزرسانی: ([a-f0-9-]{36})$/m)?.[1];
  if (!bundleCommit || !mode || !runtime || !channel || (mode === 'به‌روزرسانی دریافت‌شده' && !updateId) ||
      !/^وضعیت: بدون تغییر ثبت‌نشده$/m.test(badge)) throw Error('Runtime badge is missing clean bundle or update identity.');

  return {
    ...(receipts.length === 1 ? { connectionReceipt: receipts[0] } : {}),
    packageId, bundleCommit, runtime, channel,
    bundleSource: mode === 'نسخهٔ داخل APK' ? 'embedded' : 'ota',
    updateId: mode === 'نسخهٔ داخل APK' ? null : updateId,
  };
}

export function collectRuntimeBadge(serial, packageId, execute = args => run(getAdb(), args)) {
  const adb = args => execute(['-s', serial, ...args]);
  if (adb(['get-serialno']).trim() !== serial) throw Error('Runtime evidence came from a different ADB device.');
  return parseRuntimeBadge(adb(['exec-out', 'uiautomator', 'dump', '/dev/tty']), packageId);
}

function readProcessInstance(pid, windows, execute) {
  if (windows) {
    const ticks = execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '(Get-Process -Id ' + pid + ' -ErrorAction Stop).StartTime.ToUniversalTime().Ticks']).trim();
    if (!/^\d+$/.test(ticks)) throw Error('Could not read the Windows server process start time.');
    return ticks;
  }
  const stat = readFileSync('/proc/' + pid + '/stat', 'utf8');
  const start = stat.slice(stat.lastIndexOf(')') + 1).trim().split(/\s+/)[19];
  if (!/^\d+$/.test(start ?? '')) throw Error('Could not read the server process start time.');
  return readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim() + ':' + start;
}

export async function inspectIsolatedListener({ execute = run, request = fetch, windows = process.platform === 'win32',
  processInstance = pid => readProcessInstance(pid, windows, execute) } = {}) {
  const tcp = windows ? execute('netstat.exe', ['-ano', '-p', 'tcp']) : execute('ss', ['-H', '-ltnp']);
  const listeners = tcp.split(/\r?\n/).flatMap(line => {
    const match = windows
      ? line.match(/^\s*TCP\s+(\S+):4005\s+\S+:0\s+LISTENING\s+(\d+)\s*$/i)
      : line.match(/^LISTEN\s+\d+\s+\d+\s+(\S+):4005\s+\S+(?:\s+.*?pid=(\d+))?\s*/);
    return match ? [{ address: match[1], pid: match[2] }] : [];
  });
  const listener = listeners[0];
  if (listeners.length !== 1 || listener.address !== '127.0.0.1' || !listener.pid) {
    throw Error('Unique PID for the isolated loopback listener was not verified.');
  }
  const instance = processInstance(listener.pid);
  const response = await request('http://127.0.0.1:4005/api/services/enabled', {
    redirect: 'error', signal: AbortSignal.timeout(3000),
  });
  await response.body?.cancel();
  if (response.status !== 200) throw Error('The isolated listener did not return HTTP 200.');
  const identityResponse = await request('http://127.0.0.1:4005/admin', {
    redirect: 'error', signal: AbortSignal.timeout(3000),
  });
  if (identityResponse.status !== 200) {
    await identityResponse.body?.cancel();
    throw Error('The isolated listener did not expose its startup source identity.');
  }
  const html = await identityResponse.text();
  const identity = html.match(/^\s*const sourceIdentity = (\{[^\r\n]+\});\s*$/m)?.[1];
  const source = identity ? JSON.parse(identity) : null;
  if (!/^[a-f0-9]{40}$/.test(source?.commit ?? '') || source.dirty !== false) {
    throw Error('The isolated server did not report a clean source commit.');
  }
  if (!instance || processInstance(listener.pid) !== instance) throw Error('Server process changed during the listener check.');
  return { pid: listener.pid, commit: source.commit, instance };
}

export const isolatedStagingApi = 'https://staging.pakshu.ir/api';
const isolatedStagingHealthUrl = isolatedStagingApi + '/services/enabled';
const stagingChallengePattern = /^[a-f0-9]{64}$/;

export function stagingHostEvidenceChallengeProof(evidence, challenge) {
  if (!stagingChallengePattern.test(challenge ?? '')) throw Error('Staging host evidence challenge is invalid.');
  const sqlite = evidence?.sqlite;
  return createHash('sha256').update([
    challenge,
    String(evidence?.pid ?? ''),
    evidence?.instance ?? '',
    evidence?.commit ?? '',
    sqlite?.namespace ?? '',
    String(sqlite?.inode ?? ''),
    String(sqlite?.fd ?? ''),
    sqlite?.path ?? '',
  ].join(':')).digest('hex');
}

export function buildStagingHostEvidence(fields, challenge, { capturedAt = Date.now() } = {}) {
  if (!stagingChallengePattern.test(challenge ?? '')) throw Error('Staging host evidence challenge is invalid.');
  const evidence = {
    ...fields,
    capturedAt,
    evidenceChallenge: challenge,
  };
  evidence.challengeProof = stagingHostEvidenceChallengeProof(evidence, challenge);
  return evidence;
}

export function validateIsolatedStagingHostEvidence(evidence, { challenge } = {}) {
  if (!evidence || typeof evidence !== 'object') throw Error('Independent staging host evidence is required.');
  if (!Number.isSafeInteger(evidence.capturedAt) || evidence.capturedAt < 1) {
    throw Error('Staging host evidence must include a fresh capturedAt timestamp.');
  }
  if (challenge) {
    if (!stagingChallengePattern.test(challenge)) throw Error('Staging host evidence challenge is invalid.');
    if (evidence.evidenceChallenge !== challenge) {
      throw Error('Staging host evidence does not match the active checkpoint challenge.');
    }
    if (evidence.challengeProof !== stagingHostEvidenceChallengeProof(evidence, challenge)) {
      throw Error('Staging host evidence challenge proof did not match live identity fields.');
    }
  }
  const pid = String(evidence.pid ?? '');
  if (!/^[1-9]\d*$/.test(pid)) throw Error('Staging server PID was not verified.');
  if (typeof evidence.instance !== 'string' || !evidence.instance.trim()) {
    throw Error('Staging server start time was not verified.');
  }
  if (!/^[a-f0-9]{40}$/.test(evidence.commit ?? '') || evidence.dirty !== false) {
    throw Error('Staging server did not report a clean source commit.');
  }
  if (evidence.bind !== '127.0.0.1:4005' || evidence.sms !== 'fake') {
    throw Error('Staging server bind or SMS mode is not isolated.');
  }
  if (evidence.independentDatabase !== true) throw Error('Independent staging database was not verified.');
  if (evidence.productionFileAccess !== false || evidence.productionNetworkAccess !== false) {
    throw Error('Production file or network access is not allowed for isolated staging.');
  }
  if (evidence.realKeysPresent !== false) throw Error('Real operational keys must be absent from isolated staging.');
  if (evidence.productionOriginVerified !== true) {
    throw Error('Production origin for staging isolation was not verified.');
  }
  if (evidence.independentOperationalSecrets !== true) {
    throw Error('Staging encryption, quote, and admin settings are not independent from production.');
  }
  const sqlite = evidence.sqlite;
  if (!sqlite || typeof sqlite.namespace !== 'string' || !sqlite.namespace.trim() ||
      !/^[1-9]\d*$/.test(String(sqlite.inode ?? '')) || !/^\d+$/.test(String(sqlite.fd ?? '')) ||
      typeof sqlite.path !== 'string') {
    throw Error('Live staging SQLite inode, descriptor and namespace were not verified.');
  }
  if (!sqlite.path.startsWith('/var/lib/paksho-staging/') || sqlite.path.includes('..') ||
      sqlite.path.includes('\\') || /(?:^|\/)production(?:\/|$)/.test(sqlite.path)) {
    throw Error('Staging SQLite path is not the independent staging database.');
  }
  return {
    pid, commit: evidence.commit, instance: evidence.instance, bind: evidence.bind, sms: evidence.sms,
    capturedAt: evidence.capturedAt,
    sqlite: {
      namespace: sqlite.namespace, inode: String(sqlite.inode), fd: String(sqlite.fd), path: sqlite.path,
    },
  };
}

function assertApprovedHttpsProbe(response, requestedUrl) {
  if (response.status < 200 || response.status >= 300) {
    throw Error('The isolated staging HTTPS target did not return HTTP 200.');
  }
  if (response.redirected === true) {
    throw Error('The isolated staging HTTPS target redirected away from the approved API.');
  }
  if (typeof response.url === 'string' && response.url && response.url !== requestedUrl) {
    throw Error('The isolated staging HTTPS target redirected away from the approved API.');
  }
}

export function parseStagingHostEvidenceJson(raw) {
  if (!raw || !String(raw).trim()) throw Error('Staging host evidence collection returned no output.');
  let evidence;
  try {
    evidence = JSON.parse(String(raw).replace(/^\uFEFF/, '').trim());
  } catch {
    throw Error('Staging host evidence collection returned invalid JSON.');
  }
  if (evidence?.productionFileAccess === true || evidence?.productionNetworkAccess === true ||
      evidence?.realKeysPresent === true || evidence?.independentDatabase !== true ||
      evidence?.productionOriginVerified !== true || evidence?.independentOperationalSecrets !== true) {
    throw Error('Staging host evidence collection returned unverified isolation state.');
  }
  return evidence;
}

export async function inspectIsolatedStagingTarget({ request = fetch, hostEvidence, challenge } = {}) {
  if (!stagingChallengePattern.test(challenge ?? '')) throw Error('Staging host evidence challenge is required.');
  const host = validateIsolatedStagingHostEvidence(hostEvidence, { challenge });
  const response = await request(isolatedStagingHealthUrl, {
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  await response.body?.cancel();
  assertApprovedHttpsProbe(response, isolatedStagingHealthUrl);
  return host;
}

export function stagingHostEvidenceRemoteBash() {
  // Bash ${...} must stay literal; escape for the JavaScript template wrapper below.
  return `set -euo pipefail

PKSHO_FAIL() { printf '%s\n' "$1" >&2; exit 1; }

PKSHO_CHALLENGE="\${1:-}"
if ! printf '%s' "$PKSHO_CHALLENGE" | grep -Eq '^[a-f0-9]{64}$'; then
  PKSHO_FAIL "Staging host evidence challenge is invalid."
fi

PKSHO_path() {
  if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
    printf '%s%s' "$PKSHO_EVIDENCE_FIXTURE_ROOT" "$1"
  else
    printf '%s' "$1"
  fi
}

PKSHO_readlink() {
  PKSHO_TARGET="$1"
  if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
    if [ -L "$PKSHO_TARGET" ]; then
      readlink "$PKSHO_TARGET" 2>/dev/null || true
    elif [ -f "$PKSHO_TARGET" ]; then
      tr -d '[:space:]' < "$PKSHO_TARGET"
    else
      readlink "$PKSHO_TARGET" 2>/dev/null || true
    fi
  else
    readlink "$PKSHO_TARGET"
  fi
}

PKSHO_norm_path() {
  PKSHO_PATH_IN="$1"
  if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
    PKSHO_PATH_IN="$(printf '%s' "$PKSHO_PATH_IN" | sed 's@\\\\@/@g')"
  fi
  printf '%s' "$PKSHO_PATH_IN"
}

PKSHO_env_get() {
  PKSHO_NAME="$1"
  PKSHO_ENV_PID="\${2:-\${PKSHO_PID}}"
  PKSHO_ENV_FILE="$(PKSHO_path "/proc/\${PKSHO_ENV_PID}/environ")"
  if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
    sed -n "s/^\${PKSHO_NAME}=//p" "$PKSHO_ENV_FILE" | head -n1
  else
    python3 - "$PKSHO_NAME" "$PKSHO_ENV_FILE" <<'PKSHO_ENV_PY'
import sys
name = sys.argv[1].encode()
with open(sys.argv[2], 'rb') as handle:
    for entry in handle.read().split(bytes([0])):
        if entry.startswith(name + b'='):
            print(entry.decode().split('=', 1)[1])
            break
PKSHO_ENV_PY
  fi
}

PKSHO_secret_fingerprint() {
  PKSHO_NAME="$1"
  PKSHO_ENV_PID="$2"
  PKSHO_VAL="$(PKSHO_env_get "$PKSHO_NAME" "$PKSHO_ENV_PID")"
  if [ -z "$PKSHO_VAL" ]; then
    printf ''
    return
  fi
  printf '%s' "$PKSHO_VAL" | sha256sum | awk '{print $1}'
}

PKSHO_production_pid() {
  if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
    if [ ! -f "$(PKSHO_path /systemd/production-main-pid)" ]; then
      printf ''
      return
    fi
    tr -d '[:space:]' < "$(PKSHO_path /systemd/production-main-pid)"
  else
    systemctl show -p MainPID --value "\${PAKSHO_PRODUCTION_SYSTEMD_UNIT:-paksho.service}" 2>/dev/null || true
  fi
}

PKSHO_main_pid() {
  if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
    tr -d '[:space:]' < "$(PKSHO_path /systemd/main-pid)"
  else
    systemctl show -p MainPID --value "\${PKSHO_STAGING_SYSTEMD_UNIT:-paksho-staging.service}"
  fi
}

PKSHO_PID="$(PKSHO_main_pid)"
if ! printf '%s' "$PKSHO_PID" | grep -Eq '^[1-9][0-9]*$'; then
  PKSHO_FAIL "Staging server PID was not verified."
fi
if [ ! -d "$(PKSHO_path "/proc/\${PKSHO_PID}")" ]; then
  PKSHO_FAIL "Staging server PID was not verified."
fi

PKSHO_START="$(awk '{print $22}' "$(PKSHO_path "/proc/\${PKSHO_PID}/stat")")"
PKSHO_BOOT="$(tr -d '[:space:]' < "$(PKSHO_path /proc/sys/kernel/random/boot_id)")"
PKSHO_INSTANCE="\${PKSHO_BOOT}:\${PKSHO_START}"

PKSHO_BIND_HOST="$(PKSHO_env_get PAKSHO_BIND_HOST)"
PKSHO_BIND_PORT="$(PKSHO_env_get PORT)"
PKSHO_BIND="\${PKSHO_BIND_HOST}:\${PKSHO_BIND_PORT}"
PKSHO_SMS="$(PKSHO_env_get PAKSHO_SMS_MODE)"
if [ "$PKSHO_BIND" != "127.0.0.1:4005" ] || [ "$PKSHO_SMS" != "fake" ]; then
  PKSHO_FAIL "Staging server bind or SMS mode is not isolated."
fi

if ! command -v nsenter >/dev/null 2>&1; then
  PKSHO_FAIL "Could not enter the staging service network namespace."
fi
if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ]; then
  PKSHO_ADMIN_SOURCE="$(PKSHO_path /admin/admin.html)"
  if ! PKSHO_HTML="$(nsenter -t "$PKSHO_PID" -n cat "$PKSHO_ADMIN_SOURCE" 2>&1)"; then
    PKSHO_FAIL "Could not read the staging admin surface through its network namespace."
  fi
else
  if ! PKSHO_HTML="$(nsenter -t "$PKSHO_PID" -n curl -fsS --max-time 5 http://127.0.0.1:4005/admin 2>&1)"; then
    PKSHO_FAIL "Could not read the staging admin surface through its network namespace."
  fi
fi
PKSHO_COMMIT="$(printf '%s' "$PKSHO_HTML" | sed -n 's/.*"commit"[[:space:]]*:[[:space:]]*"\\([a-f0-9]\\{40\\}\\)".*/\\1/p' | head -n1)"
PKSHO_DIRTY="$(printf '%s' "$PKSHO_HTML" | sed -n 's/.*"dirty"[[:space:]]*:[[:space:]]*\\([^,"} ]*\\).*/\\1/p' | head -n1)"
if [ "$PKSHO_DIRTY" != "false" ] || [ -z "$PKSHO_COMMIT" ]; then
  PKSHO_FAIL "Staging server did not report a clean source commit."
fi

PKSHO_MNT_NS="$(PKSHO_readlink "$(PKSHO_path "/proc/\${PKSHO_PID}/ns/mnt")")"
PKSHO_NET_NS="$(PKSHO_readlink "$(PKSHO_path "/proc/\${PKSHO_PID}/ns/net")")"
if ! printf '%s' "$PKSHO_MNT_NS" | grep -Eq '^mnt:\[[0-9]+\]$'; then
  PKSHO_FAIL "Live staging SQLite inode, descriptor and namespace were not verified."
fi
if ! printf '%s' "$PKSHO_NET_NS" | grep -Eq '^net:\[[0-9]+\]$'; then
  PKSHO_FAIL "Staging service network namespace was not verified."
fi
PKSHO_HOST_MNT_NS="$(PKSHO_readlink "$(PKSHO_path /proc/1/ns/mnt)")"
PKSHO_HOST_NET_NS="$(PKSHO_readlink "$(PKSHO_path /proc/1/ns/net)")"
if [ "$PKSHO_MNT_NS" = "$PKSHO_HOST_MNT_NS" ] || [ "$PKSHO_NET_NS" = "$PKSHO_HOST_NET_NS" ]; then
  PKSHO_FAIL "Staging service mount or network namespace is not independent."
fi

PKSHO_SQLITE_FD=""
PKSHO_SQLITE_PATH=""
PKSHO_PROD_FILE=0
PKSHO_FD_DIR="$(PKSHO_path "/proc/\${PKSHO_PID}/fd")"
PKSHO_ROOT_PREFIX="$(PKSHO_path "/proc/\${PKSHO_PID}/root")"
for PKSHO_FD_LINK in "$PKSHO_FD_DIR"/*; do
  [ -e "$PKSHO_FD_LINK" ] || continue
  PKSHO_FD_NUM="\${PKSHO_FD_LINK##*/}"
  PKSHO_TARGET="$(PKSHO_readlink "$PKSHO_FD_LINK" 2>/dev/null || true)"
  if [ -z "$PKSHO_TARGET" ]; then
    PKSHO_TARGET="$(readlink -f "$PKSHO_FD_LINK" 2>/dev/null || true)"
  fi
  PKSHO_TARGET="$(PKSHO_norm_path "$PKSHO_TARGET")"
  PKSHO_ROOT_NORM="$(PKSHO_norm_path "$PKSHO_ROOT_PREFIX")"
  PKSHO_REL="$PKSHO_TARGET"
  if [ -n "$PKSHO_TARGET" ] && [ "\${PKSHO_TARGET#"$PKSHO_ROOT_NORM"}" != "$PKSHO_TARGET" ]; then
    PKSHO_REL="\${PKSHO_TARGET#"$PKSHO_ROOT_NORM"}"
  fi
  PKSHO_REL="$(printf '%s' "$PKSHO_REL" | sed -n 's#.*\\(/var/lib/[^ ]*\\)#\\1#p' | head -n1)"
  [ -z "$PKSHO_REL" ] && PKSHO_REL="$PKSHO_TARGET"
  PKSHO_REL="$(PKSHO_norm_path "$PKSHO_REL")"
  case "$PKSHO_REL" in
    /var/lib/paksho-staging/*)
      if [ -z "$PKSHO_SQLITE_FD" ] && printf '%s' "$PKSHO_REL" | grep -Eq '\.sqlite$'; then
        PKSHO_SQLITE_FD="$PKSHO_FD_NUM"
        PKSHO_SQLITE_PATH="$PKSHO_REL"
      fi
      ;;
    /var/lib/paksho/*)
      PKSHO_PROD_FILE=1
      ;;
    /var/lib/production/*)
      PKSHO_PROD_FILE=1
      ;;
  esac
done

if [ -z "$PKSHO_SQLITE_FD" ] || [ -z "$PKSHO_SQLITE_PATH" ]; then
  PKSHO_FAIL "Staging SQLite path is not the independent staging database."
fi
if ! printf '%s' "$PKSHO_SQLITE_PATH" | grep -Eq '^/var/lib/paksho-staging/'; then
  PKSHO_FAIL "Staging SQLite path is not the independent staging database."
fi

PKSHO_FD_PATH="$(PKSHO_path "/proc/\${PKSHO_PID}/fd/\${PKSHO_SQLITE_FD}")"
PKSHO_ROOT_DB_PATH="$(PKSHO_path "/proc/\${PKSHO_PID}/root\${PKSHO_SQLITE_PATH}")"
if [ ! -e "$PKSHO_ROOT_DB_PATH" ]; then
  PKSHO_FAIL "Independent staging database was not verified."
fi
if [ -n "\${PKSHO_EVIDENCE_FIXTURE_ROOT:-}" ] && [ ! -L "$PKSHO_FD_PATH" ] && [ -f "$PKSHO_FD_PATH" ]; then
  PKSHO_FD_STAT_PATH="$(PKSHO_norm_path "$(tr -d '[:space:]' < "$PKSHO_FD_PATH")")"
else
  PKSHO_FD_STAT_PATH="$PKSHO_FD_PATH"
fi
PKSHO_FD_INODE="$(stat -L -c '%i' "$PKSHO_FD_STAT_PATH" 2>/dev/null || true)"
PKSHO_FD_DEV="$(stat -L -c '%d' "$PKSHO_FD_STAT_PATH" 2>/dev/null || true)"
PKSHO_SQLITE_INODE="$(stat -c '%i' "$PKSHO_ROOT_DB_PATH" 2>/dev/null || true)"
PKSHO_SQLITE_DEV="$(stat -c '%d' "$PKSHO_ROOT_DB_PATH" 2>/dev/null || true)"
if [ -z "$PKSHO_FD_INODE" ] || [ -z "$PKSHO_SQLITE_INODE" ]; then
  PKSHO_FAIL "Live staging SQLite inode, descriptor and namespace were not verified."
fi
if [ "$PKSHO_SQLITE_INODE" != "$PKSHO_FD_INODE" ] || [ "$PKSHO_SQLITE_DEV" != "$PKSHO_FD_DEV" ]; then
  PKSHO_FAIL "Live staging SQLite inode, descriptor and namespace were not verified."
fi
PKSHO_INDEP_DB=1

PKSHO_NET_BAD=0
if ! PKSHO_SS_OUT="$(nsenter -t "$PKSHO_PID" -n ss -H -tn state established 2>&1)"; then
  PKSHO_FAIL "Could not inspect staging network sessions."
fi
if printf '%s' "$PKSHO_SS_OUT" | grep -Ev '(^127\.|^[[:space:]]*$)' | grep -q .; then
  PKSHO_NET_BAD=1
fi

PKSHO_REAL_KEYS=0
for PKSHO_SECRET_NAME in KAVENEGAR_API_KEY ZARINPAL_MERCHANT_ID PAKSHO_PAYMENT_SECRET PAKSHO_PRODUCTION_DATA_ENCRYPTION_KEY; do
  PKSHO_SECRET_VAL="$(PKSHO_env_get "$PKSHO_SECRET_NAME")"
  if [ -n "$PKSHO_SECRET_VAL" ]; then
    PKSHO_REAL_KEYS=1
  fi
done
PKSHO_STAGING_CRYPTO="$(PKSHO_env_get PAKSHO_DATA_ENCRYPTION_KEY)"
if [ -n "$PKSHO_STAGING_CRYPTO" ]; then
  PKSHO_CRYPTO_DB="$(PKSHO_env_get PAKSHO_SQLITE_PATH)"
  case "$PKSHO_CRYPTO_DB" in
    /var/lib/paksho-staging/*) ;;
    *) PKSHO_REAL_KEYS=1 ;;
  esac
fi

PKSHO_PROD_PID="$(PKSHO_production_pid)"
PKSHO_PRODUCTION_ORIGIN_VERIFIED=0
PKSHO_INDEPENDENT_OPS=0
if ! printf '%s' "$PKSHO_PROD_PID" | grep -Eq '^[1-9][0-9]*$'; then
  PKSHO_FAIL "Production origin for staging isolation was not verified."
fi
if [ "$PKSHO_PROD_PID" = "$PKSHO_PID" ]; then
  PKSHO_FAIL "Production origin for staging isolation was not verified."
fi
if [ ! -d "$(PKSHO_path "/proc/\${PKSHO_PROD_PID}")" ]; then
  PKSHO_FAIL "Production origin for staging isolation was not verified."
fi
PKSHO_PRODUCTION_ORIGIN_VERIFIED=1

PKSHO_TARIFF_PATH="$(PKSHO_env_get PAKSHO_TARIFF_FILE)"
case "$PKSHO_TARIFF_PATH" in
  /var/lib/paksho-staging/*) ;;
  *)
    PKSHO_FAIL "Staging effective settings are not independent from production."
    ;;
esac
PKSHO_STAGING_QUOTE="$(PKSHO_env_get PAKSHO_QUOTE_SECRET)"
PKSHO_STAGING_ADMIN="$(PKSHO_env_get PAKSHO_ADMIN_PASSWORD)"
if [ -z "$PKSHO_STAGING_QUOTE" ] || [ -z "$PKSHO_STAGING_ADMIN" ]; then
  PKSHO_FAIL "Staging effective settings were not verified."
fi

PKSHO_SHARED_SECRETS=0
for PKSHO_ISOLATION_SECRET in PAKSHO_DATA_ENCRYPTION_KEY PAKSHO_QUOTE_SECRET PAKSHO_ADMIN_PASSWORD; do
  PKSHO_STAGING_FP="$(PKSHO_secret_fingerprint "$PKSHO_ISOLATION_SECRET" "$PKSHO_PID")"
  PKSHO_PROD_FP="$(PKSHO_secret_fingerprint "$PKSHO_ISOLATION_SECRET" "$PKSHO_PROD_PID")"
  if [ -n "$PKSHO_STAGING_FP" ] && [ -n "$PKSHO_PROD_FP" ] && [ "$PKSHO_STAGING_FP" = "$PKSHO_PROD_FP" ]; then
    PKSHO_SHARED_SECRETS=1
  fi
done
if [ "$PKSHO_SHARED_SECRETS" -ne 0 ]; then
  PKSHO_FAIL "Staging encryption, quote, and admin settings are not independent from production."
fi
PKSHO_INDEPENDENT_OPS=1

PKSHO_CAPTURED_AT="$(date +%s%3N 2>/dev/null || python3 -c 'import time; print(int(time.time()*1000))')"
PKSHO_PROOF_INPUT="\${PKSHO_CHALLENGE}:\${PKSHO_PID}:\${PKSHO_INSTANCE}:\${PKSHO_COMMIT}:\${PKSHO_MNT_NS}:\${PKSHO_SQLITE_INODE}:\${PKSHO_SQLITE_FD}:\${PKSHO_SQLITE_PATH}"
PKSHO_CHALLENGE_PROOF="$(printf '%s' "$PKSHO_PROOF_INPUT" | sha256sum | awk '{print $1}')"

if [ "$PKSHO_PROD_FILE" -ne 0 ]; then
  PKSHO_FAIL "Production file or network access is not allowed for isolated staging."
fi
if [ "$PKSHO_NET_BAD" -ne 0 ]; then
  PKSHO_FAIL "Production file or network access is not allowed for isolated staging."
fi
if [ "$PKSHO_REAL_KEYS" -ne 0 ]; then
  PKSHO_FAIL "Real operational keys must be absent from isolated staging."
fi

printf '{"pid":"%s","instance":"%s","commit":"%s","dirty":false,"bind":"%s","sms":"%s","capturedAt":%s,"independentDatabase":true,"productionFileAccess":false,"productionNetworkAccess":false,"realKeysPresent":false,"productionOriginVerified":true,"independentOperationalSecrets":true,"sqlite":{"namespace":"%s","inode":"%s","fd":"%s","path":"%s"},"evidenceChallenge":"%s","challengeProof":"%s"}' \
  "$PKSHO_PID" "$PKSHO_INSTANCE" "$PKSHO_COMMIT" "$PKSHO_BIND" "$PKSHO_SMS" "$PKSHO_CAPTURED_AT" \
  "$PKSHO_MNT_NS" "$PKSHO_SQLITE_INODE" "$PKSHO_SQLITE_FD" "$PKSHO_SQLITE_PATH" "$PKSHO_CHALLENGE" "$PKSHO_CHALLENGE_PROOF"
`;
}

export function resolveStagingEvidenceBashPath(options = {}) {
  const bash = options.bash ?? (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');
  const probe = spawnSync(bash, ['--version'], { encoding: 'utf8', windowsHide: true });
  if (probe.status !== 0) return null;
  return bash;
}

export function runStagingHostEvidenceRemoteBash(challenge, options = {}) {
  if (!stagingChallengePattern.test(challenge ?? '')) throw Error('Staging host evidence challenge is invalid.');
  const bash = options.bash ?? resolveStagingEvidenceBashPath(options);
  if (!bash) throw Error('Bash is required to execute staging host evidence collection.');
  const execute = options.execute ?? ((exe, args, opts) => {
    const result = spawnSync(exe, args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: options.timeoutMs ?? 30000,
      maxBuffer: 8 * 1024 * 1024,
      ...opts,
    });
    if (result.status !== 0) {
      throw Error((result.stderr || result.stdout || 'Staging host evidence script failed.').trim());
    }
    const stderr = (result.stderr || '').trim();
    if (stderr) throw Error(stderr);
    return parseStagingHostEvidenceJson((result.stdout || '').trim());
  });
  const env = { ...process.env };
  if (options.fixtureRoot) {
    env.PKSHO_EVIDENCE_FIXTURE_ROOT = options.fixtureRoot;
    env.PATH = join(options.fixtureRoot, 'bin') + pathDelimiter + (env.PATH || '');
    if (options.ssToolFails) env.PKSHO_EVIDENCE_FIXTURE_SS_FAIL = '1';
  }
  if (options.systemdUnit) env.PAKSHO_STAGING_SYSTEMD_UNIT = options.systemdUnit;
  return execute(bash, ['-s', '--', challenge], {
    input: stagingHostEvidenceRemoteBash(),
    env,
  });
}

export function defaultStagingHostEvidenceSshExecute(target, challenge, { execute = (exe, args, opts) =>
  execFileSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024, ...opts }),
} = {}) {
  if (typeof target !== 'string' || !target.includes('@')) {
    throw Error('A staging SSH target user@host is required.');
  }
  const raw = execute('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'StrictHostKeyChecking=yes',
    '-o', 'ConnectTimeout=15',
    target,
    'bash', '-s', '--', challenge,
  ], { input: stagingHostEvidenceRemoteBash() }).trim();
  if (!raw) throw Error('Staging host evidence SSH collection returned no output.');
  return raw;
}

export function createFreshStagingHostEvidenceCollector(sshTarget, { sshExecute = defaultStagingHostEvidenceSshExecute,
  request = fetch, onBeforeCollect, maxAgeMs = 120000, now = () => Date.now(),
  randomChallenge = () => randomBytes(32).toString('hex') } = {}) {
  if (typeof sshTarget !== 'string' || !sshTarget.includes('@')) {
    throw Error('A staging SSH target user@host is required.');
  }
  const usedChallenges = new Set();
  return async function collectFreshStagingHostEvidence() {
    if (onBeforeCollect) await onBeforeCollect();
    const challenge = randomChallenge();
    if (usedChallenges.has(challenge)) throw Error('Duplicate staging host evidence challenge.');
    usedChallenges.add(challenge);
    const raw = await sshExecute(sshTarget, challenge);
    const evidence = typeof raw === 'string'
      ? parseStagingHostEvidenceJson(raw)
      : parseStagingHostEvidenceJson(JSON.stringify(raw));
    const age = now() - evidence.capturedAt;
    if (!Number.isFinite(age) || age < 0 || age >= maxAgeMs) {
      throw Error('Staging host evidence is stale or from the future.');
    }
    return inspectIsolatedStagingTarget({ hostEvidence: evidence, request, challenge });
  };
}
