import { readCompletion } from '../../features/orders/services/completionInput';
import type { ApiOrder } from '../../api/types';
import type { AddressCoordinates } from '../../types/booking';
import { normalizeSelectedLocation } from '../../services/bookingMapModel';
import { workerOrderStartTimeLabel } from './workerHomeModel';
import { classifyWorkerOrder, describeWorkerServiceFacts, type WorkerServiceCategory } from './workerServiceCategory';
import { isActiveWorkerJob, normalizeWorkerOrderStatus, workerOrderArea, type WorkerOrderStatus } from './workerOrderStatus';

/** سفارش آمادهٔ نمایش در پنل متخصص (خانه و پنل سفارش‌ها از همین شکل استفاده می‌کنند). */
export interface NativeOrder {
  durationHours?: number;
  completion?: ApiOrder['completion'];
  completionAcceptanceKey?: string | null;
  id: string;
  serviceTitle: string;
  category: WorkerServiceCategory | null;
  badge: string;
  customerName: string;
  phone: string;
  district: string;
  address: string;
  orderLocation?: AddressCoordinates | null;
  date: string;
  timeSlot: string;
  grossOrderAmount: number;
  currencyUnit?: string;
  startReported: boolean | null;
  startStatus: string | null;
  startAcceptanceKey: string | null;
  paymentMethod: 'ONLINE' | 'CASH';
  detailsNote: string;
  /** وضعیت خام سرور (CANCELLED/CONFIRMED دیگر به OPEN تبدیل نمی‌شوند). */
  status: WorkerOrderStatus;
  createdAt: string;
  /** مبلغ خام سرور؛ null یعنی سرور مبلغی نفرستاده است. */
  rawPrice: number | null;
  /** وضعیت قیمت از سرور؛ null یعنی سرور نفرستاده (رفتار قبلی). */
  priceStatus: ApiOrder['priceStatus'] | null;
  minimumBaseAmount?: number;
  publicTierBadge?: ApiOrder['publicTierBadge'];
  extension?: ApiOrder['extension'];
  agreedStartAt?: string | null;
  /** تاریخ و ساعت خام سرور، بدون مقدار جایگزین. */
  rawDate: string;
  rawTime: string;
  /** کلید خدمت از سرور (مثلاً staircase_common_areas)؛ null یعنی سرور کلیدی نفرستاده است. */
  serviceId: string | null;
  /** درخواست طلایی که فقط همین متخصص هدف آن را می‌بیند. */
  directRequest: boolean;
}

export function mapWorkerOrder(o: ApiOrder): NativeOrder {
  const classified = classifyWorkerOrder(o);
  const status = normalizeWorkerOrderStatus(o.status);
  const orderLocation = isActiveWorkerJob(status) ? normalizeSelectedLocation(o.orderLocation) : null;
  return {
    id: o.id,
    durationHours: typeof o.durationHours === 'number' ? o.durationHours : 0,
    completion: readCompletion(o.completion),
    completionAcceptanceKey: typeof o.completionAcceptanceKey === 'string' ? o.completionAcceptanceKey : null,
    serviceTitle: o.serviceTitle || 'نظافت منزل',
    category: classified.category,
    badge: classified.badge,
    customerName: o.customerName || 'مشتری',
    phone: o.customerPhone || '',
    district: workerOrderArea(o),
    address: o.address || '',
    ...(orderLocation ? { orderLocation } : {}),
    date: o.dateLabel || o.date || '—',
    timeSlot: workerOrderStartTimeLabel(o.time) || 'ساعت نامشخص',
    grossOrderAmount: typeof o.price === 'number' ? o.price : 0,
    currencyUnit: o.currencyUnit,
    startReported: typeof o.startReported === 'boolean' ? o.startReported : null,
    startStatus: typeof o.startStatus === 'string' ? o.startStatus : null,
    startAcceptanceKey: typeof o.startAcceptanceKey === 'string' ? o.startAcceptanceKey : null,
    paymentMethod: o.paymentMethod === 'ONLINE' ? 'ONLINE' : 'CASH',
    detailsNote: describeWorkerServiceFacts(o),
    status,
    createdAt: o.createdAt || '',
    rawPrice: typeof o.price === 'number' && Number.isFinite(o.price) ? o.price : null,
    priceStatus: o.priceStatus ?? null,
    minimumBaseAmount: o.minimumBaseAmount,
    publicTierBadge: o.publicTierBadge,
    extension: o.extension,
    agreedStartAt: o.agreedStartAt,
    rawDate: o.dateKey || (typeof o.date === 'string' ? o.date : ''),
    rawTime: typeof o.time === 'string' ? o.time : '',
    serviceId: typeof o.serviceId === 'string' && o.serviceId.trim() ? o.serviceId.trim() : null,
    directRequest: typeof o.directRequestWorkerId === 'string' && o.directRequestWorkerId.length > 0,
  };
}
