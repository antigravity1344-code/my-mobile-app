const PERSIAN_TEXT_PATTERN = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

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
export function shouldJustifyPersianText(
  lineCount: number,
  hasPersianText: boolean,
  writingDirection?: string,
  textAlign?: string,
): boolean {
  return lineCount > 2
    && hasPersianText
    && writingDirection !== 'ltr'
    && textAlign !== 'center'
    && textAlign !== 'left'
    && textAlign !== 'justify';
}