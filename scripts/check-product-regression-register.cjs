// Enforce a substantive new/updated regression-register row for runtime changes.
// Existing incomplete historical rows are grandfathered, not treated as accepted.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');

const register = 'docs/PRODUCT_REGRESSION_REGISTER.fa.md';
const runtime = p => /^(apps|src|server|android|ios|assets)\//.test(p) ||
  /^(App|index)(\.[a-z]+)?\.[jt]sx?$/.test(p) ||
  ['package.json', 'package-lock.json', 'app.json', 'app.customer.json', 'app.worker.json', 'app.config.js', 'app.config.ts', 'eas.json', 'babel.config.js', 'metro.config.js'].includes(p);
const statuses = new Set(['ثبت اولیه', 'گزارش باز', 'نیازمند احراز', 'تأیید عملی مالک', 'بازگشت اصلاح']);
function rows(text) {
  const result = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('|') || !line.endsWith('|')) continue;
    const cells = line.slice(1, -1).split('|').map(v => v.trim());
    if (cells[0] === 'مورد' || /^[-:\s]+$/.test(cells[0])) continue;
    if (cells.length !== 6 || !cells[0] || result.has(cells[0])) {
      throw new Error('Malformed or duplicate regression register row');
    }
    result.set(cells[0], cells);
  }
  if (!result.size) throw new Error('Regression register table missing');
  return result;
}
const placeholder = /^(?:TODO|TBD|N\/A|none|pending|-|ثبت نشده|نامشخص|در انتظار|تکمیل شود|تعیین نشده)$/i;
function validate(changed, before, after) {
  if (!changed.some(runtime) && !changed.includes(register)) return;
  const old = rows(before);
  const next = rows(after);
  for (const name of old.keys()) {
    if (!next.has(name)) throw new Error('Existing regression register entry removed');
  }
  let updated = 0;
  for (const [name, cells] of next) {
    if (JSON.stringify(old.get(name)) === JSON.stringify(cells)) continue;
    const [, behavior, identity, evidence, owner, status] = cells;
    if ([behavior, identity, evidence, owner].some(v => !v || placeholder.test(v)) ||
        behavior.length < 12 || evidence.length < 12 ||
        !/\b[0-9a-f]{40}\b/i.test(identity) || !statuses.has(status)) {
      throw new Error('Updated regression register entry requires behavior, full source SHA, test/practical evidence, owner status and valid state');
    }
    if (status === 'تأیید عملی مالک' && /^تأیید نشده|^در انتظار/.test(owner)) {
      throw new Error('Owner acceptance status contradicts owner evidence');
    }
    updated++;
  }
  if (changed.some(runtime) && updated === 0) {
    throw new Error('Runtime change requires a substantive regression register entry');
  }
}
// Compare committed trees. Disable rename detection so moves retain both
// paths as a deletion and an addition.
function checkRevision(base, head, git) {
  const entry = git('ls-tree', head, '--', register).trimEnd();
  if (!/^100(?:644|755) blob [0-9a-f]{40}\t/.test(entry) ||
      entry.split('\t')[1] !== register) {
    throw new Error('Required regression register missing or not a regular file: ' + register);
  }
  const changed = git('diff', '--no-renames', '--name-only', '-z', base, head).split('\0').filter(Boolean);
  if (changed.some(runtime) || changed.includes(register)) {
    validate(changed, git('show', base + ':' + register), git('show', head + ':' + register));
  }
}

// Real Git fixtures exercise the same revision check used in CI.
function testGitRevisions(baseText, completeText) {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const root = fs.realpathSync(os.tmpdir());
  const scenarios = [
    ['deleted register rejected', (dir) => fs.unlinkSync(path.join(dir, register)),
      /Required regression register missing/],
    ['renamed register rejected', (dir) => fs.renameSync(path.join(dir, register), path.join(dir, 'docs/renamed.md')),
      /Required regression register missing/],
    ['runtime move outside scope without registration rejected', (dir) =>
      fs.renameSync(path.join(dir, 'src/example.ts'), path.join(dir, 'example.ts')),
      /Runtime change requires a substantive regression register entry/],
    ['runtime move with complete registration accepted', (dir) => {
      fs.renameSync(path.join(dir, 'src/example.ts'), path.join(dir, 'example.ts'));
      fs.writeFileSync(path.join(dir, register), completeText);
    }, null],
  ];
  for (const [name, change, error] of scenarios) {
    const dir = fs.mkdtempSync(path.join(root, 'paksho-register-test-'));
    const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    try {
      git('init', '-q', '--template=');
      git('config', 'user.name', 'Regression fixture');
      git('config', 'user.email', 'fixture@example.invalid');
      git('config', 'commit.gpgsign', 'false');
      git('config', 'diff.renames', 'true');
      fs.mkdirSync(path.join(dir, 'docs'));
      fs.mkdirSync(path.join(dir, 'src'));
      fs.writeFileSync(path.join(dir, register), baseText);
      fs.writeFileSync(path.join(dir, 'src/example.ts'), 'export const fixture = true;\n');
      git('add', '--all');
      git('commit', '-qm', 'fixture base');
      const base = git('rev-parse', 'HEAD').trim();
      change(dir);
      git('add', '--all');
      git('commit', '-qm', 'fixture change');
      const head = git('rev-parse', 'HEAD').trim();
      if (name.includes('move')) {
        assert.match(git('diff', '--name-status', '-M', base, head), /R100\s+src\/example\.ts\s+example\.ts/);
      } else if (name.includes('renamed')) {
        assert.match(git('diff', '--name-status', '-M', base, head), /R100\s+docs\/PRODUCT_REGRESSION_REGISTER\.fa\.md\s+docs\/renamed\.md/);
      }
      if (error) assert.throws(() => checkRevision(base, head, git), error);
      else checkRevision(base, head, git);
      console.log('Git fixture PASS: ' + name);
    } finally {
      // Only remove the fresh fixture, never any user checkout.
      const resolved = fs.realpathSync(dir);
      if (path.dirname(resolved) !== root || !path.basename(resolved).startsWith('paksho-register-test-')) {
        throw new Error('Unexpected fixture location; refusing cleanup');
      }
      fs.rmSync(resolved, { recursive: true, force: true });
    }
  }
  return scenarios.length;
}
function selfTest() {
  const base = '| مورد | رفتار | SHA | آزمون | مالک | وضعیت |\n|---|---|---|---|---|---|\n| تاریخ تولد | سابقه قبلی | ثبت نشده | ثبت نشده | تأیید نشده | گزارش باز |\n';
  const complete = '| تاریخ تولد | حفظ قالب تاریخ ورود فارسی | aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa | آزمون قالب تاریخ ۱۵ از ۱۵ موفق | تأیید نشده؛ آزمون گوشی باز | نیازمند احراز |\n';
  const changed = ['src/example.ts', register];
  const next = base.replace(/\| تاریخ تولد.*\n/, complete);
  const cases = [
    () => validate(changed, base, next),
    () => assert.throws(() => validate(['src/example.ts'], base, base)),
    () => assert.throws(() => validate(changed, base, next.replace('آزمون قالب تاریخ ۱۵ از ۱۵ موفق', 'TODO'))),
    () => assert.throws(() => validate(changed, base, next.replace('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'aaaaaaa'))),
    () => assert.throws(() => validate(changed, base, next.replace('نیازمند احراز', 'تأیید عملی مالک'))),
    () => assert.throws(() => validate(changed, base, next + complete)),
    () => assert.throws(() => validate(changed, base, base.replace('تاریخ تولد', 'مورد دیگری'))),
    () => validate(['.github/workflows/governance.yml'], '', ''),
    () => assert.throws(() => validate(changed, base, base.replace('سابقه قبلی', 'سابقه قبلی '))),
    () => validate([register], base, next),
    () => assert.throws(() => validate(['App.worker.tsx'], base, base)),
  ];
  cases.forEach(test => test());
  const total = cases.length + testGitRevisions(base, next);
  console.log('Regression register acceptance: ' + total + '/' + total + ' passed');
}
if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest();
  else {
    const [base, head] = process.argv.slice(2);
    if (![base, head].every(v => /^[0-9a-f]{40}$/.test(v || ''))) {
      throw new Error('Expected base and head commit SHAs');
    }
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
    checkRevision(base, head, git);
    console.log('Regression register check passed (structural check, not owner approval).');
  }
}
