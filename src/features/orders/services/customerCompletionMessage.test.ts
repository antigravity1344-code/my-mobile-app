import { expect, it } from 'vitest';
import { completionStatusText } from './completionInput';
it('tells the customer which role must resubmit after an admin rejection', () => {
  expect(completionStatusText('rejected', 'customer')).toContain('متخصص باید');
  expect(completionStatusText('rejected')).toContain('اصلاح و دوباره ثبت کنید');
  expect(completionStatusText('pending', 'customer')).toBe(completionStatusText('pending'));
});
