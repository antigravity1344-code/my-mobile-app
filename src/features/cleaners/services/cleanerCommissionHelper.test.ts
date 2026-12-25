import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(join(__dirname, relativePath), 'utf8');

describe('legacy marketplace commission helper', () => {
  it('does not keep a local 20 percent commission constant or tier commission discount', () => {
    const types = read('../types/cleaner.ts');
    const card = read('../components/CleanerCard.tsx');
    const detail = read('../components/CleanerDetailModal.tsx');
    expect(types).not.toMatch(/BASE_PLATFORM_COMMISSION_RATE/);
    expect(types).not.toMatch(/CLEANER_TIER_COMMISSION_DISCOUNT/);
    expect(types).not.toMatch(/CLEANER_TIER_PRICE_MULTIPLIER/);
    expect(card).not.toMatch(/commissionRate|cleanerNetAmount|0\.25/);
    expect(detail).not.toMatch(/commissionRate|cleanerNetAmount|0\.25/);
  });
});
