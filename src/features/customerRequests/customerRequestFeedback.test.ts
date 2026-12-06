import { expect, it } from 'vitest';
import { createCustomerRequestSubmissionGate, customerRequestAddressTone } from './customerRequestFeedback';
it('keeps an untouched blank address neutral and reveals empty fields after interaction', () => {
  expect(customerRequestAddressTone('', false)).toBe('neutral');
  expect(customerRequestAddressTone('   ', true)).toBe('error');
  expect(customerRequestAddressTone('آدرس آزمایشی', true)).toBe('entered');
});
it('prevents a second send until a successful request is followed by explicit reset', () => {
  const gate = createCustomerRequestSubmissionGate();
  expect(gate.begin()).toBe(true);
  gate.reset();
  expect(gate.begin()).toBe(false);
  gate.finish(true);
  expect(gate.begin()).toBe(false);
  gate.reset();
  expect(gate.begin()).toBe(true);
  gate.finish(false);
  expect(gate.begin()).toBe(true);
});
