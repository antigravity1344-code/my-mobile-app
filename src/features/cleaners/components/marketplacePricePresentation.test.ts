import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARKETPLACE_PRICE_PENDING_MESSAGE } from '../utils/specialtyLabels';

const read = (fileName: string) => readFileSync(join(__dirname, fileName), 'utf8');

describe('marketplace specialist price presentation', () => {
  it('uses the pending-service amount message instead of a local sample price', () => {
    expect(MARKETPLACE_PRICE_PENDING_MESSAGE).toBe('مبلغ پس از انتخاب خدمت محاسبه می‌شود');

    const labels = readFileSync(join(__dirname, '../utils/specialtyLabels.ts'), 'utf8');
    expect(labels).not.toMatch(/MARKETPLACE_BASE_PRICE/);
    expect(labels).not.toMatch(/150_000|150000/);

    for (const fileName of ['CleanerCard.tsx', 'CleanerDetailModal.tsx']) {
      const source = read(fileName);
      expect(source).toContain('MARKETPLACE_PRICE_PENDING_MESSAGE');
      expect(source).not.toMatch(/MARKETPLACE_BASE_PRICE/);
      expect(source).not.toMatch(/calculateTieredPrice/);
      expect(source).not.toMatch(/CLEANER_TIER_PRICE_MULTIPLIER/);
      expect(source).not.toMatch(/150_000|150000|۱۵۰/);
    }
  });
});
