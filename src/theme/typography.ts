const PERSIAN_TEXT_PATTERN = /(?=[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])\p{L}/u;

/** Extract visible text recursively, including nested React text elements and fragments. */
export function getVisibleText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(getVisibleText).join('');
  if (value && typeof value === 'object' && 'props' in value) {
    const props = (value as { props?: { children?: unknown } }).props;
    return getVisibleText(props?.children);
  }
  return '';
}

export function containsPersianText(value: unknown): boolean {
  return PERSIAN_TEXT_PATTERN.test(getVisibleText(value));
}

/** Justify only Persian paragraphs that actually occupy more than two rendered lines. */
export type TypographyRole = 'heading' | 'paragraph' | 'iconHeading' | 'preserve';

export function shouldJustifyPersianText(
  lineCount: number,
  hasPersianText: boolean,
  writingDirection?: string,
  textAlign?: string,
  role: TypographyRole = 'preserve',
): boolean {
  return role === 'paragraph'
    && lineCount > 2
    && hasPersianText
    && writingDirection !== 'ltr'
    && textAlign !== 'justify';
}