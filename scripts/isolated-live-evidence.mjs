import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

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

export function validateIsolatedStagingHostEvidence(evidence) {
  if (!evidence || typeof evidence !== 'object') throw Error('Independent staging host evidence is required.');
  if (!Number.isSafeInteger(evidence.capturedAt) || evidence.capturedAt < 1) {
    throw Error('Staging host evidence must include a fresh capturedAt timestamp.');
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

export async function inspectIsolatedStagingTarget({ request = fetch, hostEvidence } = {}) {
  const host = validateIsolatedStagingHostEvidence(hostEvidence);
  const response = await request(isolatedStagingHealthUrl, {
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  await response.body?.cancel();
  assertApprovedHttpsProbe(response, isolatedStagingHealthUrl);
  return host;
}

export function createFreshStagingHostEvidenceCollector(path, { readFile = readFileSync, request = fetch,
  onBeforeRead, maxAgeMs = 120000, now = () => Date.now() } = {}) {
  if (typeof path !== 'string' || !path.trim()) throw Error('A staging host evidence file path is required.');
  let lastCapturedAt = -1;
  let previousContentHash;
  return async function collectFreshStagingHostEvidence() {
    if (onBeforeRead) await onBeforeRead();
    statSync(path);
    const bytes = readFile(path);
    const contentHash = createHash('sha256').update(bytes).digest('hex');
    const evidence = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    if (!Number.isSafeInteger(evidence.capturedAt) || evidence.capturedAt <= lastCapturedAt) {
      throw Error('Staging host evidence must be collected again with a newer capturedAt timestamp.');
    }
    if (previousContentHash === contentHash) {
      throw Error('Staging host evidence file was not refreshed before this checkpoint.');
    }
    const age = now() - evidence.capturedAt;
    if (!Number.isFinite(age) || age < 0 || age >= maxAgeMs) {
      throw Error('Staging host evidence is stale or from the future.');
    }
    const host = await inspectIsolatedStagingTarget({ hostEvidence: evidence, request });
    lastCapturedAt = evidence.capturedAt;
    previousContentHash = contentHash;
    return host;
  };
}
