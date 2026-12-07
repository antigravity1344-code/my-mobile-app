import {
  STAIR_SERVICE,
  buildingOptions,
  calculateStaircase,
} from '../../../../server/pricing/staircase';
import { getStaircaseRates } from '../../../config/serviceAvailability';
import {
  isServiceOptionAllowed,
  isTierExempt,
  servicePricingMode,
} from '../../../config/serviceAvailability';
import { SOFA_SERVICE_ID, sofaQuoteShape } from '../../../config/sofaPricingMode';
import type { PricingType } from '../../../types/service';
import type { FinalPrice } from '../../../utils/pricing';
import { displayCurrencyUnit } from './money';

export const NO_TARIFF_MESSAGE = 'تعرفه این خدمت هنوز تعیین نشده است.';
export const CONNECTION_MESSAGE =
  'ارتباط برقرار نشد. لطفاً اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.';
export const QUOTE_EXPIRED_MESSAGE = 'اعتبار نمایش قیمت تمام شده است. قیمت را دوباره دریافت کنید.';
export const QUOTE_STALE_MESSAGE = 'قیمت معتبر نیست. مبلغ جدید را ببینید و دوباره تأیید کنید.';

const NON_OPTION_KEYS = new Set([
  'durationHours',
  'price',
  'total',
  'basePrice',
  'confirmedTotal',
  'quoteToken',
]);

export type CustomerWorkerTier = 'gray' | 'silver' | 'gold';
export function tierLockApplies(serviceId: string | undefined, offerMode: boolean): boolean {
  return !offerMode && !!serviceId && !isTierExempt(serviceId);
}

export type QuoteSelection = {
  serviceId: string;
  pricingType: PricingType | string;
  durationHours: number;
  serviceOptions: Record<string, string | number | boolean>;
  workerTier?: CustomerWorkerTier;
  directRequestWorkerId?: string;
};

export type QuoteRequestBody = {
  serviceId: string;
  quantity?: number;
  options: Record<string, string | number | boolean>;
  workerTier?: CustomerWorkerTier;
  directRequestWorkerId?: string;
};

export type ServerQuoteLine = { id: string; amount: number };

export type ServerQuote = {
  quoteToken: string;
  subtotal: number;
  surcharges: ServerQuoteLine[];
  discounts: ServerQuoteLine[];
  total: number;
  currencyUnit: string;
  extraHourlyRate?: number;
  tariffVersionId: string;
  expiresAt: string;
};

export type QuoteView =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; quote: ServerQuote; request: QuoteRequestBody }
  | { status: 'unavailable'; message: string; code?: string }
  | { status: 'network'; message: string };

type QuoteTransport = (
  body: QuoteRequestBody,
) => Promise<{ success?: boolean; code?: string; message?: string; quote?: unknown } | null>;

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function optionValue(value: unknown): string | number | boolean | null {
  if (typeof value === 'boolean') return value;
  if (isInteger(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && value.length <= 80) return value;
  return null;
}

export function quoteOptions(
  options: Record<string, unknown> | null | undefined,
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  if (!options) return clean;
  for (const key of Object.keys(options).sort()) {
    if (NON_OPTION_KEYS.has(key)) continue;
    const value = optionValue(options[key]);
    if (value != null) clean[key] = value;
  }
  return clean;
}

function quoteOptionsForService(
  serviceId: string,
  options: Record<string, unknown> | null | undefined,
): Record<string, string | number | boolean> {
  const clean = quoteOptions(options);
  return Object.fromEntries(
    Object.entries(clean).filter(
      ([optionId]) => optionId === 'offerId' || isServiceOptionAllowed(serviceId, optionId),
    ),
  );
}

function positiveIntegerOption(options: Record<string, string | number | boolean>): number | null {
  for (const key of ['quantity', 'count', 'area', 'floors', 'mattresses']) {
    const value = options[key];
    if (isInteger(value) && value > 0) return value;
  }
  return null;
}

function withWorkerTier(
  body: QuoteRequestBody,
  selection: QuoteSelection,
  options: QuoteRequestBody['options'],
): QuoteRequestBody {
  if (
    selection.directRequestWorkerId &&
    !Object.prototype.hasOwnProperty.call(options, 'offerId')
  ) {
    return { ...body, directRequestWorkerId: selection.directRequestWorkerId };
  }
  if (!selection.workerTier || Object.prototype.hasOwnProperty.call(options, 'offerId'))
    return body;
  return { ...body, workerTier: selection.workerTier };
}

export function buildQuoteRequest(
  selection: QuoteSelection,
): { ok: true; body: QuoteRequestBody } | { ok: false; message: string } {
  const serviceId = selection.serviceId.trim();
  if (!serviceId) return { ok: false, message: 'خدمت را انتخاب کنید.' };
  if (serviceId === STAIR_SERVICE) {
    const rates = getStaircaseRates();
    if (!rates) return { ok: false, message: 'تعرفهٔ محاسباتی راه‌پله هنوز در دسترس نیست.' };
    const options = buildingOptions(selection.serviceOptions);
    if (!calculateStaircase(rates, options))
      return { ok: false, message: 'تعدادهای ساختمان را کامل کنید.' };
    if (selection.serviceOptions.offerId) options.offerId = selection.serviceOptions.offerId;
    return {
      ok: true,
      body: withWorkerTier({ serviceId, quantity: 1, options }, selection, options),
    };
  }
  if (serviceId === SOFA_SERVICE_ID) {
    const mode = servicePricingMode(serviceId);
    const shaped = sofaQuoteShape(mode, quoteOptions(selection.serviceOptions));
    if (!shaped) {
      return {
        ok: false,
        message: mode
          ? 'تعداد تشک یا نوع نشیمن مبل را انتخاب کنید.'
          : 'این خدمت فعلاً در دسترس نیست.',
      };
    }
    return {
      ok: true,
      body: withWorkerTier(
        { serviceId, quantity: shaped.quantity, options: shaped.options },
        selection,
        shaped.options,
      ),
    };
  }
  const options = quoteOptionsForService(serviceId, selection.serviceOptions);
  if (selection.pricingType === 'hourly') {
    if (!isInteger(selection.durationHours) || selection.durationHours < 1) {
      return { ok: false, message: 'مدت خدمت را انتخاب کنید.' };
    }
    return {
      ok: true,
      body: withWorkerTier(
        { serviceId, quantity: selection.durationHours, options },
        selection,
        options,
      ),
    };
  }
  if (selection.pricingType === 'fixed') {
    return { ok: true, body: withWorkerTier({ serviceId, options }, selection, options) };
  }
  // The form quantity is separate from the tariff allowlist of priced options.
  const quantity = positiveIntegerOption(quoteOptions(selection.serviceOptions));
  if (quantity == null) return { ok: false, message: 'تعداد یا متراژ را انتخاب کنید.' };
  return { ok: true, body: withWorkerTier({ serviceId, quantity, options }, selection, options) };
}

export function quoteSelectionKey(selection: QuoteSelection): string {
  const built = buildQuoteRequest(selection);
  if (!built.ok) return `blocked:${selection.serviceId}:${built.message}`;
  return JSON.stringify(built.body);
}

function lines(value: unknown): ServerQuoteLine[] | null {
  if (!Array.isArray(value)) return null;
  const result: ServerQuoteLine[] = [];
  for (const line of value) {
    if (!line || typeof line !== 'object') return null;
    const id = (line as { id?: unknown }).id;
    const amount = (line as { amount?: unknown }).amount;
    if (typeof id !== 'string' || !id || !isInteger(amount)) return null;
    result.push({ id, amount });
  }
  return result;
}

export function parseServerQuote(raw: unknown): ServerQuote | null {
  if (!raw || typeof raw !== 'object') return null;
  const quote = raw as Record<string, unknown>;
  if (
    typeof quote.quoteToken !== 'string' ||
    quote.quoteToken.length === 0 ||
    quote.quoteToken.length > 32768
  )
    return null;
  if (!isInteger(quote.subtotal) || !isInteger(quote.total)) return null;
  if (typeof quote.currencyUnit !== 'string' || quote.currencyUnit.trim() === '') return null;
  if (typeof quote.tariffVersionId !== 'string' || quote.tariffVersionId.trim() === '') return null;
  if (typeof quote.expiresAt !== 'string' || quote.expiresAt.trim() === '') return null;
  const surcharges = lines(quote.surcharges);
  const discounts = lines(quote.discounts);
  if (!surcharges || !discounts) return null;
  return {
    quoteToken: quote.quoteToken,
    subtotal: quote.subtotal,
    surcharges,
    discounts,
    total: quote.total,
    currencyUnit: quote.currencyUnit,
    ...(isInteger(quote.extraHourlyRate) && quote.extraHourlyRate > 0
      ? { extraHourlyRate: quote.extraHourlyRate }
      : {}),
    tariffVersionId: quote.tariffVersionId,
    expiresAt: quote.expiresAt,
  };
}

/** Show the server integer and its own unit. No rate conversion and no assumed toman label. */
export function formatServerAmount(amount: number, currencyUnit: string): string {
  return `${amount.toLocaleString('fa-IR')} ${displayCurrencyUnit(currencyUnit)}`;
}

export function serverQuoteAsFinalPrice(quote: ServerQuote): FinalPrice {
  const discountAmount = quote.discounts.reduce((sum, line) => sum + line.amount, 0);
  return {
    subtotal: quote.subtotal,
    earlyBirdDiscountRate: 0,
    earlyBirdDiscountAmount: 0,
    tierDiscountRate: 0,
    tierDiscountAmount: 0,
    recurringDiscountRate: 0,
    recurringDiscountAmount: 0,
    discountRate: 0,
    discountAmount,
    recurringDiscountDeferred: false,
    total: quote.total,
  };
}

export function isQuoteRefreshCode(code: unknown): boolean {
  return code === 'PRICE_CHANGED' || code === 'QUOTE_EXPIRED';
}

export type StoredQuote = { key: string; generation: number; view: QuoteView };

export function isQuoteUnexpired(quote: ServerQuote, now = Date.now()): boolean {
  const expiresAt = Date.parse(quote.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt > now;
}

/** A quote can be confirmed only when it is the current selection and its server expiry is still ahead. */
export function confirmableServerQuote(
  view: QuoteView,
  selection: QuoteSelection | null,
  now = Date.now(),
): view is Extract<QuoteView, { status: 'ready' }> {
  if (!selection || view.status !== 'ready' || !isQuoteUnexpired(view.quote, now)) return false;
  const built = buildQuoteRequest(selection);
  return built.ok && JSON.stringify(built.body) === JSON.stringify(view.request);
}

/** Drop a stored quote as soon as the selection or fetch generation changes, before the next response arrives. */
export function quoteViewForSelection(
  stored: StoredQuote,
  selection: QuoteSelection | null,
  generation: number,
  now = Date.now(),
): QuoteView {
  if (!selection) return { status: 'idle' };
  const built = buildQuoteRequest(selection);
  if (!built.ok) return { status: 'unavailable', message: built.message };
  const key = JSON.stringify(built.body);
  if (stored.generation !== generation || stored.key !== key) return { status: 'loading' };
  if (
    stored.view.status === 'ready' &&
    (JSON.stringify(stored.view.request) !== key || !isQuoteUnexpired(stored.view.quote, now))
  ) {
    return { status: 'loading' };
  }
  return stored.view;
}

export async function requestServerQuote(
  body: QuoteRequestBody,
  transport?: QuoteTransport,
): Promise<QuoteView> {
  const send =
    transport ??
    (async (payload) => {
      const { apiFetch } = await import('../../../api/apiClient');
      return apiFetch('/pricing/quote', { method: 'POST', body: JSON.stringify(payload) });
    });
  let response: Awaited<ReturnType<QuoteTransport>>;
  try {
    response = await send(body);
  } catch {
    return { status: 'network', message: CONNECTION_MESSAGE };
  }
  if (!response || response.success !== true) {
    if (!response || response.message === CONNECTION_MESSAGE) {
      return { status: 'network', message: CONNECTION_MESSAGE };
    }
    const message =
      response.code === 'NO_TARIFF' || response.message === NO_TARIFF_MESSAGE
        ? NO_TARIFF_MESSAGE
        : typeof response.message === 'string' && response.message
          ? response.message
          : 'قیمت این خدمت از سرور دریافت نشد.';
    return { status: 'unavailable', message, code: response.code };
  }
  const quote = parseServerQuote(response.quote);
  if (!quote) return { status: 'unavailable', message: 'پاسخ قیمت سرور قابل نمایش نیست.' };
  return { status: 'ready', quote, request: body };
}
