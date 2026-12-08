import { describe, expect, it } from 'vitest';
import { BOOKING_START_SLOTS } from './bookingStartSlots';

describe('booking start times', () => {
  it('offers every whole hour from 08:00 through 17:00 without gaps', () => {
    expect(BOOKING_START_SLOTS.map((slot) => slot.startTime)).toEqual([
      '08:00', '09:00', '10:00', '11:00', '12:00',
      '13:00', '14:00', '15:00', '16:00', '17:00',
    ]);
    expect(BOOKING_START_SLOTS.every((slot) => slot.isAvailable)).toBe(true);
    expect(new Set(BOOKING_START_SLOTS.map((slot) => slot.id)).size).toBe(10);
  });
});
