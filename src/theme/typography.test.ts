import { describe, expect, it } from 'vitest';
import { containsPersianText, getVisibleText, shouldJustifyPersianText } from './typography';

describe('shared Persian typography policy', () => {
  it('detects Persian prose in nested text but excludes numeric and Latin values', () => {
    const persian = '\u0645\u062a\u0646 \u0641\u0627\u0631\u0633\u06cc';
    expect(containsPersianText(persian)).toBe(true);
    expect(containsPersianText([{ props: { children: persian } }, ' 123'])).toBe(true);
    expect(containsPersianText('English text 123')).toBe(false);
    expect(containsPersianText('IR123456789012345678901234')).toBe(false);
    expect(containsPersianText('\u06f1\u06f2\u06f3\u066a')).toBe(false);
    expect(getVisibleText(['A', { props: { children: 'B' } }, 3])).toBe('AB3');
  });
  it('justifies three or more actual lines of prose even when originally centered', () => {
    expect(shouldJustifyPersianText(3, true, 'rtl', 'right', 'paragraph')).toBe(true);
    expect(shouldJustifyPersianText(3, true, 'rtl', 'center', 'paragraph')).toBe(true);
    expect(shouldJustifyPersianText(4, true, undefined, undefined, 'paragraph')).toBe(true);
    expect(shouldJustifyPersianText(2, true, 'rtl', 'center', 'paragraph')).toBe(false);
    expect(shouldJustifyPersianText(1, true, 'rtl', 'right', 'paragraph')).toBe(false);
  });
  it('preserves headings with and without icons, numeric data, LTR and explicit justify', () => {
    for (const role of ['heading', 'iconHeading', 'preserve'] as const)
      expect(shouldJustifyPersianText(4, true, 'rtl', 'right', role)).toBe(false);
    expect(shouldJustifyPersianText(3, true, 'ltr', 'left', 'paragraph')).toBe(false);
    expect(shouldJustifyPersianText(3, false, 'rtl', 'right', 'paragraph')).toBe(false);
    expect(shouldJustifyPersianText(3, true, 'rtl', 'justify', 'paragraph')).toBe(false);
  });
});
