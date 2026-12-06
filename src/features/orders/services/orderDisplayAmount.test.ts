import { describe, expect, it } from 'vitest';
import { orderDisplayAmount } from './money';

describe('order display amount', () => {
  it('uses the confirmed extended total, not the original booking price', () => {
    expect(orderDisplayAmount({ status: 'COMPLETED', completion: { status: 'completed', finalAmount: 562500 } }, 250000))
      .toBe(562500);
  });
  it('keeps the estimate until completion is confirmed', () => {
    for (const status of ['pending', 'disputed', 'rejected']) {
      expect(orderDisplayAmount({ status: 'ACCEPTED', completion: { status, finalAmount: 562500 } }, 250000)).toBe(250000);
    }
    expect(orderDisplayAmount({ status: 'COMPLETED', completion: { status: 'pending', finalAmount: 562500 } }, 250000)).toBe(250000);
  });
  it('preserves legacy fallback and accepts an explicit zero final amount', () => {
    expect(orderDisplayAmount({ status: 'COMPLETED' }, 250000)).toBe(250000);
    expect(orderDisplayAmount({ status: 'COMPLETED', completion: { status: 'completed', finalAmount: 0 } }, 250000)).toBe(0);
    expect(orderDisplayAmount({ status: 'COMPLETED', completion: { status: 'completed', finalAmount: NaN } }, 250000)).toBe(250000);
  });
});
