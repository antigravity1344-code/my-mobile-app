import { describe, expect, it } from 'vitest';
import { createGpsRequestGate, GPS_RECEIVED_MESSAGE, GPS_UNAVAILABLE_MESSAGE, messageForGpsResult } from './gpsFeedback';

describe('GPS feedback', () => {
  it('confirms that coordinates were found without promising an address lookup', () => {
    expect(messageForGpsResult(true)).toEqual({ tone: 'success', message: GPS_RECEIVED_MESSAGE });
  });

  it('offers manual address entry when coordinates are missing', () => {
    expect(messageForGpsResult(false)).toEqual({ tone: 'error', message: GPS_UNAVAILABLE_MESSAGE });
  });

  it('describes known failures without guessing the cause of unknown ones', () => {
    expect(messageForGpsResult(false, 'permission_denied').message).toContain('مجوز');
    expect(messageForGpsResult(false, 'services_disabled').message).toContain('خاموش');
    expect(messageForGpsResult(false, 'timeout').message).toContain('زمان انتظار');
    expect(messageForGpsResult(false, 'unavailable').message).toBe(GPS_UNAVAILABLE_MESSAGE);
  });

  it('allows only one request at a time and permits retry after it finishes', () => {
    const gate = createGpsRequestGate();
    const first = gate.begin()!;
    expect(gate.begin()).toBeNull();
    expect(gate.finish(first)).toBe(true);
    expect(gate.begin()).not.toBeNull();
  });

  it('discards a late result after the city changes without clearing the next request', () => {
    const gate = createGpsRequestGate();
    const old = gate.begin()!;
    gate.invalidate();
    const next = gate.begin()!;
    expect(gate.finish(old)).toBe(false);
    expect(gate.begin()).toBeNull();
    expect(gate.finish(next)).toBe(true);
  });
});
