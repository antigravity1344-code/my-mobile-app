import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateTieredPrice } from './cleanerPricing';

const read = (relativePath: string) => readFileSync(join(__dirname, relativePath), 'utf8');

describe('legacy marketplace commission helper', () => {
  it('does not keep a local 20 percent commission constant or tier commission discount', () => {
    const types = read('../types/cleaner.ts');
    const pricing = read('./cleanerPricing.ts');
    expect(types).not.toMatch(/BASE_PLATFORM_COMMISSION_RATE/);
    expect(types).not.toMatch(/CLEANER_TIER_COMMISSION_DISCOUNT/);
    expect(pricing).not.toMatch(/BASE_PLATFORM_COMMISSION_RATE/);
    expect(pricing).not.toMatch(/commissionRate/);
    expect(pricing).not.toMatch(/commissionAmount/);
    expect(pricing).not.toMatch(/cleanerNetAmount/);
    expect(pricing).not.toMatch(/0\.25/);
  });

  it('keeps tier price uplift without inventing a replacement commission rate', () => {
    const mid = calculateTieredPrice(1_000_000, 'MID');
    expect(mid.finalPrice).toBe(1_300_000);
    expect(mid).not.toHaveProperty('commissionRate');
    expect(mid).not.toHaveProperty('cleanerNetAmount');
  });
});
