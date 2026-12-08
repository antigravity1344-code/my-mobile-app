import { WEB_PREVIEW_GATE } from '../../config/webPreviewGate';
import type { ApiOrder } from '../../api/types';
import { normalizeSelectedLocation } from '../../services/bookingMapModel';
import { previewAuditMock, startPreviewNetworkAudit, stopPreviewNetworkAudit } from './previewNetworkAudit';
/** DEV-ONLY. No production auth or network data is used in preview. */
type Role = 'customer' | 'worker';
export type Scenario = 'PENDING' | 'ACCEPTED' | 'IN_PROGRESS' | 'CANCEL_REQUESTED' | 'COMPLETED' | 'CANCELLED' | 'EMPTY' | 'ERROR';
let role: Role | null = null;
let closing = false;
let generation = 0;
/** A retired preview remains fenced until its entire JS runtime is destroyed by reload. */
export function previewClosing(): boolean { return closing; }
export function previewGeneration(): number { return generation; }
export function previewCanCommit(epoch: number): boolean { return epoch === generation && !closing; }
export function beginPreviewShutdown(): void {
  if (role === null) return;
  closing = true;
  generation += 1;
  endMapWorkerPilot();
  store.clear();
  console.info('[PAKSHO_PREVIEW_NETWORK_AUDIT]', 'preview_quarantined');
}

let scenario: Scenario = 'PENDING';
const store = new Map<string, string>();

export const previewAvailable = (): boolean => {
  const flagged = process.env.EXPO_PUBLIC_PAKSHO_UI_PREVIEW === '1';
  const dev = typeof __DEV__ !== 'undefined' && __DEV__;
  if (dev && flagged) return true;
  // Browser QA only (document exists). Native store builds stay closed.
  return typeof document !== 'undefined' && WEB_PREVIEW_GATE;
};

export function beginPreview(nextRole: Role): void {
  if (!previewAvailable()) return;
  if (closing) return; // A retired JS context must reload before any new session.
  role = nextRole;
  endMapWorkerPilot();
  generation += 1;
  startPreviewNetworkAudit();
  scenario = 'PENDING';
  store.clear();
}
export function endPreview(): void {
  // An active preview can only retire into quarantine. Its pending callbacks must
  // never fall through to real networking, tokens or persistent storage.
  if (role !== null) { beginPreviewShutdown(); return; }
  if (closing) return;
  role = null;
  generation += 1;
  stopPreviewNetworkAudit();
  scenario = 'PENDING';
  store.clear();
}
export function previewActive(): boolean { return previewAvailable() && role !== null; }
export function previewRole(): Role | null { return previewActive() ? role : null; }
export function previewScenario(): Scenario { return scenario; }
export function setPreviewScenario(next: Scenario): void { if (previewActive()) scenario = next; }
export function previewRead(key: string): string | null { return closing ? null : store.get(key) ?? null; }
export function previewWrite(key: string, value: string): void { if (!closing) store.set(key, value); }
export function previewRemove(key: string): void { if (!closing) store.delete(key); }


/** Dedicated QA-only in-memory order; never reaches a server or persistent storage. */
export const MAP_PILOT_WORKER_ID = 'PREVIEW-MAP-WORKER';
const MAP_PILOT_ORDER_ID = 'PREVIEW-MAP-LOCATION-ORDER';
let mapWorkerOrder: (ApiOrder & { area: string }) | null = null;
function localTehranPilot(): boolean {
  return previewActive() && !closing && role === 'customer' &&
    typeof __DEV__ !== 'undefined' && __DEV__ &&
    process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === 'tehran' &&
    process.env.EXPO_PUBLIC_API_URL === 'http://127.0.0.1:8091/api';
}
export function beginMapWorkerPilot(value: unknown, address: string): boolean {
  const point = normalizeSelectedLocation(value);
  if (!localTehranPilot() || !point || mapWorkerOrder || typeof address !== 'string' || address.length > 300) return false;
  mapWorkerOrder = {
    id: MAP_PILOT_ORDER_ID, customerId: 'PREVIEW-MAP-CUSTOMER',
    customerName: 'مشتری آزمایشی نقشه', customerPhone: '', customerAvatar: '',
    cleanerId: null, cleanerName: null, cleanerAvatar: null,
    serviceId: 'home_unit_cleaning', serviceTitle: 'سفارش آزمایشی مکان‌یابی',
    area: 'تهران', address: address.trim() || 'نشانی متنی آزمایشی وارد نشده است.',
    orderLocation: point, date: '1405/09/17', time: '10:00', durationHours: 3,
    price: 450000, currencyUnit: 'toman', paymentMethod: 'CASH',
    status: 'PENDING', createdAt: '2026-12-08T00:00:00Z',
  };
  return true;
}
export function endMapWorkerPilot(): void { mapWorkerOrder = null; }
function mapPilotResponse(path: string, method: string, options: RequestInit): unknown | undefined {
  if (!localTehranPilot() || !mapWorkerOrder) return undefined;
  const row = mapWorkerOrder;
  if (method === 'GET' && path === '/orders/available') {
    const { orderLocation: _privatePoint, ...visible } = row;
    return { success: true, orders: row.status === 'PENDING' ? [{ ...visible, address: row.area }] : [] };
  }
  if (method === 'GET' && path === '/orders') {
    return { success: true, orders: row.status === 'ACCEPTED' ? [{ ...row, orderLocation: { ...row.orderLocation! } }] : [] };
  }
  if (path === '/orders/' + MAP_PILOT_ORDER_ID + '/accept' && method === 'PUT') {
    let body;
    try { body = JSON.parse(typeof options.body === 'string' ? options.body : 'null'); } catch { return { success: false }; }
    if (row.status !== 'PENDING' || !body || Object.keys(body).length !== 1 || body.cleanerId !== MAP_PILOT_WORKER_ID) return { success: false };
    mapWorkerOrder = { ...row, status: 'ACCEPTED', cleanerId: MAP_PILOT_WORKER_ID, cleanerName: 'متخصص آزمایشی نقشه' };
    return { success: true };
  }
  return undefined;
}

const order = () => ({
  id: 'PREVIEW-ORDER-1',
  customerId: 'PREVIEW-CUSTOMER',
  workerId: 'PREVIEW-WORKER',
  cleanerId: scenario === 'PENDING' ? null : 'PREVIEW-WORKER',
  cleanerName: 'متخصص نمونه',
  serviceId: 'home_unit_cleaning',
  serviceTitle: 'نظافت منزل',
  customerName: 'مشتری نمونه',
  date: '۱۴۰۵/۰۷/۲۵',
  time: '۰۹:۰۰',
  durationHours: 3,
  address: 'تهران، خیابان نمونه، پلاک آزمایشی',
  price: 450000,
  paymentMethod: 'CASH',
  status: scenario,
  createdAt: '2026-10-12T08:00:00.000Z',
  detailsNote: '',
  notes: '',
});
/** All calls are handled in-memory; unknown URLs deliberately fail closed. */
export async function previewApi(endpoint: string, options: RequestInit = {}): Promise<any> {
  if (!previewActive()) throw new Error('Preview transport used outside preview');
  if (closing) return { success: false, message: 'نشست پیش‌نمایش پایان یافته است.' };
  const method = (options.method || 'GET').toUpperCase();
  previewAuditMock(method);
  const path = endpoint.split('?')[0];
  // Only the explicit, memory-only map acceptance fixture can simulate its own PUT.
  const mapPilot = mapPilotResponse(path, method, options);
  if (mapPilot !== undefined) return mapPilot;
  // Reject all other mutations, including wallet, addresses, alerts and logout.
  if (method !== 'GET') return { success: false, message: 'این عملیات در پیش‌نمایش غیرفعال است؛ داده‌ای ارسال نشد.' };
  // Explicit development-only synthetic map; native Image bypasses JS fetch audit.
  if (path === '/booking-map' &&
      typeof __DEV__ !== 'undefined' && __DEV__ &&
      (process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === '1' || process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === 'tehran') &&
      process.env.EXPO_PUBLIC_API_URL === 'http://127.0.0.1:8091/api') {
    return { success: true, map: { available: true,
      tilePath: process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === 'tehran' ? '/api/booking-map/real-tiles/{z}/{x}/{y}.png' : '/api/booking-map/tiles/{z}/{x}/{y}.png',
      attribution: process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === 'tehran' ? 'نقشه محلی آزمایشی تهران | © OpenStreetMap contributors · BBBike (ODbL)' : 'تصویر آزمایشی — نقشه واقعی نیست',
      attributionUrl: process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === 'tehran' ? 'https://www.openstreetmap.org/copyright' : 'https://example.test/synthetic-fixture' } };
  }
  if (scenario === 'ERROR' && (path === '/orders' || path === '/orders/available')) {
    return { success: false, message: 'خطای آزمایشی دریافت سفارش‌ها' };
  }
  if (path === '/orders/available' && method === 'GET')
    return { success: true, orders: scenario === 'EMPTY' ? [] : [order()] };
  if (path === '/orders' && method === 'GET')
    return { success: true, orders: scenario === 'EMPTY' ? [] : [order()] };
  if (path === '/notifications' && method === 'GET')
    return { success: true, notifications: [{ id: 'PREVIEW-N-1', orderId: 'PREVIEW-ORDER-1', title: 'اعلان نمایشی', body: 'این اعلان واقعی نیست.', createdAt: '2026-10-12T08:00:00.000Z', readAt: null }] };
  if (path === '/wallet') return { success: true, balance: 0, transactions: [] };
  if (path === '/loyalty') return { success: true, loyalty: { tier: 'NEW', title: 'عضو جدید', discountPercentage: 0, completedOrdersCount: 0, nextTierOrderTarget: 0 } };
  if (path === '/workers/me/tier') {
    return {
      success: true, tierKey: 'gray', tierSince: null,
      next: { tierKey: 'silver', remainingOrders: 8, remainingPoints: 0, minRating: 4, ratingMet: true, progress: 0.6 },
    };
  }
  if (path === '/offers' && role === 'customer') return { success: true, offers: [] };
  if (path === '/workers/me/offers' && role === 'worker') return { success: true, minBasisPoints: 7000, maxBasisPoints: 10000, offers: [] };
  if (path === '/workers/me/rating') return { success: true, average: null, count: 0 };
  if (path === '/workers/me/weekly-income') {
    return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
  }
  if (path === '/workers/me/address' && role === 'worker') {
    return { success: true, address: 'تهران، خیابان نمونه، پلاک آزمایشی' };
  }
  if (path === '/service-areas' || (path === '/workers/me/service-area' && role === 'worker')) {
    return { success: true, area: null, catalog: { version: 0, defaultCityId: 'preview-city',
      cities: [{ id: 'preview-city', name: 'شهر نمونه', neighborhoods: ['محله نمونه'] }] } };
  }
  if (path === '/workers/me/skills' && role === 'worker') {
    return { success: true, skills: ['home_unit_cleaning'] };
  }
  if (path === '/users/addresses') return { success: true, addresses: [] };
  if (path === '/users/me') return { success: true, user: {
    id: role === 'worker' ? 'PREVIEW-WORKER' : 'PREVIEW-CUSTOMER',
    phone: '09000000000', name: role === 'worker' ? 'علی رضایی' : 'مشتری نمونه',
    role: role === 'worker' ? 'WORKER' : 'CUSTOMER', status: 'ACTIVE',
    skills: role === 'worker' ? ['home_unit_cleaning'] : [],
  }};
  return { success: false, message: 'اطلاعات این بخش هنوز در پیش‌نمایش نمونه‌سازی نشده است.' };
}
