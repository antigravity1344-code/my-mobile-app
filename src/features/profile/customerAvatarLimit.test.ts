import { expect, it } from 'vitest';
import { customerAvatarFitsLimit } from './customerAvatarLimit';
it('checks the complete encoded avatar including its prefix against the server limit', () => {
  const prefix = 'data:image/jpeg;base64,';
  expect(customerAvatarFitsLimit(prefix + 'A'.repeat(400000 - prefix.length))).toBe(true);
  expect(customerAvatarFitsLimit(prefix + 'A'.repeat(400001 - prefix.length))).toBe(false);
});
