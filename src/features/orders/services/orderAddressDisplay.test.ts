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
    const expected = 'تهران، محله آزمایشی، خیابان آزمایشی، کوچه ۵، پلاک ۱۲، واحد ۴، طبقه ۲';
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
  it('offers explicit replacement of an existing written address without silently changing it', () => {
    const wizard = readFileSync(join(__dirname, '../../../components/booking/NativeBookingWizard.tsx'), 'utf8');
    expect(wizard).toContain('addressSuggestion.suggestion && addressSuggestion.suggestion.street.trim() !== booking.addressDetails.fullAddress.trim()');
    expect(wizard).toContain('if (booking.addressDetails.fullAddress.trim()) {');
    expect(wizard).toContain("{ text: 'جایگزینی', onPress: applySuggestion }");
    expect(wizard).toContain("booking.updateAddressField('fullAddress', suggested.street)");
  });
});


it('offers a per-order optional floor and uses the submitted address in customer review', () => {
  const wizard = readFileSync(join(__dirname, '../../../components/booking/NativeBookingWizard.tsx'), 'utf8').replace(/\r\n/g, '\n');
  expect(wizard).toContain('accessibilityLabel="طبقه (اختیاری)" keyboardType="numeric"');
  expect(formatSubmittedAddress({ city: 'تهران', fullAddress: 'خیابان آزمایشی', plaque: '12', floor: '-1' })).toContain('طبقه -1');
  expect(formatSubmittedAddress({ city: 'تهران', fullAddress: 'خیابان آزمایشی', plaque: '12', floor: '0' })).toContain('طبقه 0');
  expect(wizard).toContain("value={booking.addressDetails.floor ?? ''}");
  expect(wizard).toContain("booking.updateAddressField('floor', value)");
  expect(wizard).toContain("unit: address.unit || '',\n      floor: '',");
  expect(wizard).toContain('آدرس: {formatSubmittedAddress({ ...booking.addressDetails, plaque: normalizePersianDigits(booking.addressDetails.plaque), unit: normalizePersianDigits(booking.addressDetails.unit) })}');
  expect(formatSubmittedAddress({ district: 'محله آزمایشی', fullAddress: 'خیابان آزمایشی', plaque: '12', floor: '' })).toBe('محله آزمایشی، خیابان آزمایشی، پلاک 12');
});

it('centers the successful order submission heading', () => {
  const wizard = readFileSync(join(__dirname, '../../../components/booking/NativeBookingWizard.tsx'), 'utf8');
  expect(wizard).toContain('<Text style={styles.successTitle} typographyRole="heading">سفارش ثبت شد</Text>');
  expect(wizard).toContain("successTitle: { textAlign: 'center',");
});
