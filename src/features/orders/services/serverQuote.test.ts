import {
  STAIR_SERVICE,
  DEFAULT_RATES,
  calculateStaircase,
} from '../../../../server/pricing/staircase';
import { setPricingRules } from '../../../config/serviceAvailability';
import {
  NO_TARIFF_MESSAGE,
  buildQuoteRequest,
  confirmableServerQuote,
  formatServerAmount,
  isQuoteRefreshCode,
  parseServerQuote,
  quoteSelectionKey,
  quoteViewForSelection,
  requestServerQuote,
  serverQuoteAsFinalPrice,
  type QuoteSelection,
} from './serverQuote';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const quote = {
  quoteToken: 'signed-token',
  subtotal: 1050,
  surcharges: [{ id: 'tools', amount: 50 }],
  discounts: [{ id: 'early', amount: 105 }],
  total: 945,
  currencyUnit: 'minor',
  tariffVersionId: 'v-published',
  expiresAt: '2099-01-01T00:00:00.000Z',
};

describe('server quote contract', () => {
  beforeEach(() => {
    setPricingRules([
      {
        serviceId: 'home_unit_cleaning',
        model: 'hourly',
        optionIds: ['detergent', 'gender'],
        exemptFromTierLock: false,
      },
      { serviceId: 'hourly_labor', model: 'hourly', optionIds: [], exemptFromTierLock: false },
      { serviceId: 'home', model: 'hourly', optionIds: ['detergent'], exemptFromTierLock: false },
    ]);
  });

  afterEach(() => setPricingRules([]));

  it('prices one building from current database rates and fingerprints changing floors or pack', () => {
    const rates = { ...DEFAULT_RATES, parkingFloor: 100000 };
    setPricingRules([
      { serviceId: STAIR_SERVICE, model: 'fixed', exemptFromTierLock: true, staircaseRates: rates },
    ]);
    try {
      const selection = {
        serviceId: STAIR_SERVICE,
        pricingType: 'fixed',
        durationHours: 4,
        serviceOptions: {
          floors: 5,
          unitsPerFloor: 4,
          parkingFloors: 2,
          noLift: true,
          detergent: true,
        },
      };
      const result = buildQuoteRequest(selection);
      if (!result.ok) throw new Error(result.message);
      expect(result.body.quantity).toBe(1);
      expect(calculateStaircase(rates, result.body.options)?.total).toBe(1636100);
      expect(quoteSelectionKey(selection)).not.toBe(
        quoteSelectionKey({
          ...selection,
          serviceOptions: { ...selection.serviceOptions, floors: 6 },
        }),
      );
    } finally {
      setPricingRules([]);
    }
  });

  it('asks the server for the selected service, duration and options', () => {
    const built = buildQuoteRequest({
      serviceId: 'home_unit_cleaning',
      pricingType: 'hourly',
      durationHours: 4,
      serviceOptions: { detergent: true, durationHours: 4, price: 150000 },
    });
    expect(built).toEqual({
      ok: true,
      body: { serviceId: 'home_unit_cleaning', quantity: 4, options: { detergent: true } },
    });
  });

  it('drops hourly-labor UI-only fields that are absent from the active tariff', () => {
    const built = buildQuoteRequest({
      serviceId: 'hourly_labor',
      pricingType: 'hourly',
      durationHours: 4,
      serviceOptions: { hours: 4, workerCount: '۲ نفر', tools: true },
    });
    expect(built).toEqual({
      ok: true,
      body: { serviceId: 'hourly_labor', quantity: 4, options: {} },
    });
  });

  it('uses the entered painting area even when it is not a priced tariff option', () => {
    setPricingRules([{ serviceId: 'building_painting', model: 'area', optionIds: ['providePaint'], exemptFromTierLock: false }]);
    const selection = {
      serviceId: 'building_painting', pricingType: 'per_sqm', durationHours: 4,
      serviceOptions: { area: 10, providePaint: false, fullPutty: true, price: 9999 },
    };
    expect(buildQuoteRequest(selection)).toEqual({
      ok: true, body: { serviceId: 'building_painting', quantity: 10, options: { providePaint: false } },
    });
    expect(quoteSelectionKey(selection)).not.toBe(quoteSelectionKey({
      ...selection, serviceOptions: { ...selection.serviceOptions, area: 11 },
    }));
    expect(buildQuoteRequest({ ...selection, serviceOptions: { ...selection.serviceOptions, area: 0 } }).ok).toBe(false);
  });

  it('sends the chosen worker tier and keeps an offer booking on its own price', () => {
    const tiered = buildQuoteRequest({
      serviceId: 'home_unit_cleaning',
      pricingType: 'hourly',
      durationHours: 4,
      serviceOptions: { detergent: true },
      workerTier: 'silver',
    });
    expect(tiered).toEqual({
      ok: true,
      body: {
        serviceId: 'home_unit_cleaning',
        quantity: 4,
        options: { detergent: true },
        workerTier: 'silver',
      },
    });
    const offered = buildQuoteRequest({
      serviceId: 'home_unit_cleaning',
      pricingType: 'hourly',
      durationHours: 3,
      serviceOptions: { offerId: 'offer-1' },
      workerTier: 'gold',
    });
    expect(offered).toEqual({
      ok: true,
      body: { serviceId: 'home_unit_cleaning', quantity: 3, options: { offerId: 'offer-1' } },
    });
  });

  it('does not invent a quantity for a count that the customer has not chosen', () => {
    const built = buildQuoteRequest({
      serviceId: 'sofa',
      pricingType: 'count_based',
      durationHours: 3,
      serviceOptions: { sofaSeats: '۷ نفره' },
    });
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.message).toBe('تعداد یا متراژ را انتخاب کنید.');
  });

  it('changes the quote key when an option changes', () => {
    const base = {
      serviceId: 'home',
      pricingType: 'hourly' as const,
      durationHours: 4,
      serviceOptions: { detergent: false },
    };
    expect(quoteSelectionKey(base)).not.toBe(
      quoteSelectionKey({ ...base, serviceOptions: { detergent: true } }),
    );
    expect(quoteSelectionKey(base)).not.toBe(quoteSelectionKey({ ...base, durationHours: 5 }));
  });

  it('keeps the server amount and unit without converting them', () => {
    const parsed = parseServerQuote(quote);
    expect(parsed?.total).toBe(945);
    expect(parsed?.subtotal).toBe(1050);
    expect(parsed?.surcharges).toEqual([{ id: 'tools', amount: 50 }]);
    expect(parsed?.discounts).toEqual([{ id: 'early', amount: 105 }]);
    expect(parsed?.currencyUnit).toBe('minor');
    expect(formatServerAmount(945, 'minor')).toBe(`${(945).toLocaleString('fa-IR')} minor`);
    expect(formatServerAmount(945, 'minor')).not.toContain('تومان');
    expect(formatServerAmount(600000, 'TOMAN')).toBe('۶۰۰٬۰۰۰ تومان');
    expect(formatServerAmount(600000, 'rial')).toBe('۶۰۰٬۰۰۰ ریال');
    expect(serverQuoteAsFinalPrice(parsed!).total).toBe(945);
  });

  it('rejects a quote that has no currency unit', () => {
    expect(parseServerQuote({ ...quote, currencyUnit: '' })).toBeNull();
    expect(parseServerQuote({ ...quote, currencyUnit: 'تومان' })?.currencyUnit).toBe('تومان');
  });

  it('shows the missing-tariff message and does not create a zero price', async () => {
    const view = await requestServerQuote(
      { serviceId: 'missing', quantity: 1, options: {} },
      async () => ({ success: false, code: 'NO_TARIFF', message: NO_TARIFF_MESSAGE }),
    );
    expect(view.status).toBe('unavailable');
    if (view.status === 'unavailable') {
      expect(view.message).toBe(NO_TARIFF_MESSAGE);
      expect(JSON.stringify(view)).not.toContain('"total":0');
    }
  });

  it('keeps a network failure from becoming an order price', async () => {
    const view = await requestServerQuote(
      { serviceId: 'home', quantity: 2, options: {} },
      async () => {
        throw new Error('offline');
      },
    );
    expect(view).toEqual({
      status: 'network',
      message: expect.stringContaining('ارتباط برقرار نشد'),
    });
  });

  it('requires a new confirmation after the server reports a changed or expired price', () => {
    expect(isQuoteRefreshCode('PRICE_CHANGED')).toBe(true);
    expect(isQuoteRefreshCode('QUOTE_EXPIRED')).toBe(true);
    expect(isQuoteRefreshCode('ORDER_REQUEST_CONFLICT')).toBe(false);
  });

  it('keeps a previous quote unconfirmable when the selection changes or a new fetch starts', () => {
    const selection: QuoteSelection = {
      serviceId: 'home',
      pricingType: 'hourly',
      durationHours: 4,
      serviceOptions: {},
    };
    const request = { serviceId: 'home', quantity: 4, options: {} };
    const ready = { status: 'ready' as const, quote, request };
    const stored = { key: JSON.stringify(request), generation: 1, view: ready };
    expect(confirmableServerQuote(ready, selection, Date.parse('2098-01-01T00:00:00.000Z'))).toBe(
      true,
    );
    expect(quoteViewForSelection(stored, { ...selection, durationHours: 5 }, 1).status).toBe(
      'loading',
    );
    expect(quoteViewForSelection(stored, selection, 2).status).toBe('loading');
    expect(confirmableServerQuote(ready, { ...selection, durationHours: 5 })).toBe(false);
  });

  it('rejects an expired quote even when the selection still matches', () => {
    const selection: QuoteSelection = {
      serviceId: 'home',
      pricingType: 'hourly',
      durationHours: 4,
      serviceOptions: {},
    };
    const request = { serviceId: 'home', quantity: 4, options: {} };
    const ready = { status: 'ready' as const, quote, request };
    const stored = { key: JSON.stringify(request), generation: 1, view: ready };
    const afterExpiry = Date.parse('2100-01-01T00:00:00.000Z');
    expect(confirmableServerQuote(ready, selection, afterExpiry)).toBe(false);
    expect(quoteViewForSelection(stored, selection, 1, afterExpiry).status).toBe('loading');
  });
});
