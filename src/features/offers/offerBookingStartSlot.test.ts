import { expect, it } from 'vitest';
import { offerBookingStartSlot, offerDurationChoices } from './offerBookingDraft';
import { submittedTimeText } from '../orders/services/orderPayload';
it('stores 09:00 rather than the availability window 09:00–13:00 while duration choices remain unchanged', () => {
  expect(offerDurationChoices('2026-12-07T05:30:00Z', '2026-12-07T09:30:00Z')).toEqual([1, 2, 3, 4]);
  const slot = offerBookingStartSlot('trial', '09:00');
  expect(slot.startTime).toBe('09:00');
  expect(submittedTimeText(slot)).toBe('ساعت ۰۹:۰۰');
});
