import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { displayCurrencyUnit, formatStoredAmount, reloadedOrderMoney, summarizeCompletedSpend } from './money';

describe('server currency after reload', () => {
  it('keeps the server unit and the same amount on the reloaded order', () => {
    const money = reloadedOrderMoney({ price: 1, pricing: { total: 945, currencyUnit: 'minor' } });
    expect(money.total).toBe(945);
    expect(money.currencyUnit).toBe('minor');
    expect(formatStoredAmount(money.total, money.currencyUnit)).toBe(`${(945).toLocaleString('fa-IR')} minor`);
    expect(formatStoredAmount(money.total, money.currencyUnit)).not.toContain('تومان');
    const mapper = readFileSync(join(__dirname, 'orderService.ts'), 'utf8');
    expect(mapper).toContain('reloadedOrderMoney({ price: o.price, pricing: storedPricing })');
    expect(mapper).toContain('quoteCurrencyUnit: reloadedMoney.currencyUnit');
  });

  it('localizes known labels without converting amounts or changing the stored unit', () => {
    const money = reloadedOrderMoney({ price: 600000, pricing: { total: 600000, currencyUnit: 'toman' } });
    expect(money.currencyUnit).toBe('toman');
    expect(formatStoredAmount(money.total, money.currencyUnit)).toBe('۶۰۰٬۰۰۰ تومان');
    expect(formatStoredAmount(600000, 'IRR')).toBe('۶۰۰٬۰۰۰ ریال');
  });

  it('localizes completion-form labels on both specialist surfaces', () => {
    expect(displayCurrencyUnit(' TOMAN ')).toBe('تومان');
    expect(displayCurrencyUnit('IRR')).toBe('ریال');
    expect(displayCurrencyUnit('minor')).toBe('minor');
    for (const screen of ['native/NativeWorkerPortal.tsx', 'dashboard/SpecialistPortalScreen.tsx']) {
      const source = readFileSync(join(__dirname, '../../..', 'components', screen), 'utf8');
      expect(source).toContain("displayCurrencyUnit(order.currencyUnit ?? '') || 'تومان'");
    }
  });

  it('localizes the income report unit labels', () => {
    for (const screen of ['native/WorkerIncomeReportNativePanel.tsx', 'dashboard/WorkerIncomeReportPanel.tsx']) {
      expect(readFileSync(join(__dirname, '../../..', 'components', screen), 'utf8')).toContain('displayCurrencyUnit(total.currencyUnit)');
    }
  });

  it('does not change a historical amount that has no server unit', () => {
    const money = reloadedOrderMoney({ price: 150000, pricing: { total: 150000 } });
    expect(money.total).toBe(150000);
    expect(money.currencyUnit).toBeUndefined();
    expect(formatStoredAmount(money.total, money.currencyUnit)).toBe(`${(150000).toLocaleString('fa-IR')} تومان`);
  });

  it('sums one currency and refuses to add different units together', () => {
    const same = summarizeCompletedSpend([
      { status: 'COMPLETED', pricing: { total: 100 }, quoteCurrencyUnit: 'minor' },
      { status: 'COMPLETED', pricing: { total: 50 }, quoteCurrencyUnit: 'minor' },
      { status: 'PENDING', pricing: { total: 999 }, quoteCurrencyUnit: 'minor' },
    ]);
    expect(same).toEqual({ totalSpent: 150, currencyUnit: 'minor', mixed: false });
    const historical = summarizeCompletedSpend([
      { status: 'COMPLETED', pricing: { total: 100 } },
      { status: 'COMPLETED', pricing: { total: 50 } },
      { status: 'CANCELLED', pricing: { total: 25 } },
    ]);
    expect(historical.totalSpent).toBe(150);
    expect(historical.currencyUnit).toBeNull();
    expect(historical.mixed).toBe(false);
    const mixed = summarizeCompletedSpend([
      { status: 'COMPLETED', pricing: { total: 100 }, quoteCurrencyUnit: 'minor' },
      { status: 'COMPLETED', pricing: { total: 50 } },
    ]);
    expect(mixed.mixed).toBe(true);
    expect(mixed.totalSpent).toBe(0);
  });
});
