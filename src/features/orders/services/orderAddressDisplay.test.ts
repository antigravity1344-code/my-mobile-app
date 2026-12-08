import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
vi.mock('expo-constants', () => ({ default: { expoConfig: null, expoGoConfig: null } }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: vi.fn() } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined), removeItem: vi.fn(async () => undefined) },
}));
import { formatSubmittedAddress } from './orderPayload';
import { mapApiOrderForCustomer } from './orderService';
import { mapWorkerOrder } from '../../../components/native/workerOrderMapper';
import type { ApiOrder } from '../../../api/types';

describe('written booking address across customer and assigned specialist', () => {
  it('preserves the manually entered address, city, plaque, unit and floor before and after reload', () => {
    const draft = { district: 'محله آزمایشی', city: 'تهران', fullAddress: 'خیابان آزمایشی، کوچه ۵', plaque: '۱۲', unit: '۴', floor: '۲' };
    const expected = 'محله آزمایشی، تهران، خیابان آزمایشی، کوچه ۵، پلاک ۱۲، واحد ۴، طبقه ۲';
    const submitted = formatSubmittedAddress(draft);
    expect(submitted).toBe(expected);
    const api = { id: 'QA-ADDRESS', status: 'ACCEPTED', address: submitted, area: draft.district } as ApiOrder;
    expect(formatSubmittedAddress(mapApiOrderForCustomer(api).address)).toBe(expected);
    expect(mapWorkerOrder(api).address).toBe(expected);
  });
  it('uses the submitted address formatter in the actual customer detail', () => {
    const detail = readFileSync(join(__dirname, '../components/OrderDetailModal.tsx'), 'utf8');
    expect(detail).toContain('const addressLine = formatSubmittedAddress(order.address)');
    expect(detail).toContain('{addressLine}</Text>');
  });
  it('only offers suggested street insertion when the written address is empty', () => {
    const wizard = readFileSync(join(__dirname, '../../../components/booking/NativeBookingWizard.tsx'), 'utf8');
    expect(wizard).toContain('addressSuggestion.suggestion && !booking.addressDetails.fullAddress.trim()');
    expect(wizard).toContain("booking.updateAddressField('fullAddress', suggested.street)");
  });
});
