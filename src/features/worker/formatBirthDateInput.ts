import { normalizePersianDigits } from '../../utils/bookingValidation';

/** Format numeric entry as YYYY/MM/DD without inserting a trailing separator. */
export function formatBirthDateInput(value: string): string {
  const digits = normalizePersianDigits(value).replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('/');
}
