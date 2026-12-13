import { normalizePersianDigits } from '../../utils/bookingValidation';

/** Format numeric entry as YYYY/MM/DD and keep an explicitly typed separator visible. */
export function formatBirthDateInput(value: string): string {
  const normalized = normalizePersianDigits(value);
  const hasTrailingSeparator = /\/$/.test(normalized);
  const digits = normalized.replace(/\D/g, '').slice(0, 8);
  const formatted = [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('/');

  if (hasTrailingSeparator && (digits.length === 4 || digits.length === 6)) {
    return `${formatted}/`;
  }

  return formatted;
}
