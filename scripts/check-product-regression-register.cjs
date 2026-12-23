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
  console.log('Regression register acceptance: ' + cases.length + '/' + cases.length + ' passed');
}
if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest();
  else {
    const [base, head] = process.argv.slice(2);
    if (![base, head].every(v => /^[0-9a-f]{40}$/.test(v || ''))) {
      throw new Error('Expected base and head commit SHAs');
    }
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
    const changed = git('diff', '--name-only', '-z', base, head).split('\0').filter(Boolean);
    if (changed.some(runtime) || changed.includes(register)) {
      validate(changed, git('show', base + ':' + register), git('show', head + ':' + register));
    }
    console.log('Regression register check passed (structural check, not owner approval).');
  }
}
