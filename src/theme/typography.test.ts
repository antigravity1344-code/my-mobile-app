import { describe, expect, it } from 'vitest';
import { containsPersianText, getVisibleText, shouldJustifyPersianText } from './typography';

describe('shared Persian typography policy', () => {
  it('detects Persian text in strings and nested text children', () => {
    const persian = '\u0645\u062a\u0646 \u0641\u0627\u0631\u0633\u06cc';
    expect(containsPersianText(persian)).toBe(true);
    expect(containsPersianText([{ props: { children: persian } }, ' 123'])).toBe(true);
    expect(containsPersianText('English text 123')).toBe(false);
    expect(getVisibleText(['A', { props: { children: 'B' } }, 3])).toBe('AB3');
  });

  it('justifies Persian copy only when the rendered text exceeds two lines', () => {
    expect(shouldJustifyPersianText(3, true, 'rtl', 'right')).toBe(true);
    expect(shouldJustifyPersianText(4, true, undefined, undefined)).toBe(true);
    expect(shouldJustifyPersianText(2, true, 'rtl', 'right')).toBe(false);
    expect(shouldJustifyPersianText(1, true, 'rtl', 'right')).toBe(false);
    expect(shouldJustifyPersianText(3, false, 'rtl', 'right')).toBe(false);
  });

  it('preserves explicit centered, left-aligned and LTR content', () => {
    expect(shouldJustifyPersianText(4, true, 'ltr', 'left')).toBe(false);
    expect(shouldJustifyPersianText(4, true, 'rtl', 'center')).toBe(false);
    expect(shouldJustifyPersianText(4, true, undefined, 'left')).toBe(false);
    expect(shouldJustifyPersianText(4, true, 'rtl', 'justify')).toBe(false);
  });
});