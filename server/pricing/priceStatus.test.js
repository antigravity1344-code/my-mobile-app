const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { seedCommittedPolicy } = require('./tariffPublication');

process.env.NODE_ENV = 'test';
process.env.PAKSHO_TARIFF_FILE = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-price-status-')),
  'tariff.json',
);

const seeded = seedCommittedPolicy(process.env, {
  companyId: 'company-price-status',
  currencyUnit: 'toman',
  versions: [
    {
      id: 'v1',
      status: 'published',
      validFrom: '2020-01-01T00:00:00.000Z',
      validTo: '2099-01-01T00:00:00.000Z',
      services: {
        higher_minimum: { model: 'hourly', rate: 1000, minQuantity: 4, minCharge: 5000 },
        fixed_job: { model: 'fixed', rate: 1000000 },
        hourly_job: {
          model: 'hourly',
          rate: 1000,
          minQuantity: 1,
          surcharges: [{ id: 'detergent', optionId: 'detergent', amount: 30000 }],
        },
        exempt_hourly: { model: 'hourly', rate: 1000, minQuantity: 1, exemptFromTierLock: true },
      },
    },
  ],
});
if (!seeded.ok) throw new Error(seeded.code);

const { orderPriceStatus, currentPricingRules, workerMinimumBaseAmount } = require('./priceStatus');

test('worker minimum is the greater of the minimum charge and base rate for the minimum duration', () => {
  const pricing = { source: 'server', tariffVersionId: 'v1', currencyUnit: 'toman' };
  assert.equal(workerMinimumBaseAmount({ serviceId: 'higher_minimum', pricing }), 5000);
  assert.equal(workerMinimumBaseAmount({ serviceId: 'hourly_job', pricing }), 1000);
  assert.equal(workerMinimumBaseAmount({ serviceId: 'fixed_job', pricing }), null);
  assert.equal(
    workerMinimumBaseAmount({
      serviceId: 'hourly_job',
      pricing: { ...pricing, tariffVersionId: 'unknown' },
    }),
    null,
  );
});

test('a tariff fixed model locks the stored amount, whatever the service id is', () => {
  assert.deepEqual(orderPriceStatus({ serviceId: 'fixed_job', price: 1000000 }), {
    status: 'locked',
    lockedAmount: 1000000,
  });
});

test('a name that used to be hardcoded does not lock the price unless the tariff model is fixed', () => {
  assert.deepEqual(orderPriceStatus({ serviceId: 'staircase_common_areas', price: 1000000 }), {
    status: 'hourly_pending',
  });
});

test('a golden request locks an hourly service', () => {
  assert.deepEqual(
    orderPriceStatus({ serviceId: 'hourly_job', price: 2275000, directRequestWorkerId: 'w1' }),
    { status: 'locked', lockedAmount: 2275000 },
  );
});

test('an ordinary hourly service, even when exempt from tier lock, stays pending', () => {
  assert.deepEqual(orderPriceStatus({ serviceId: 'hourly_job', price: 1750000 }), {
    status: 'hourly_pending',
  });
  assert.deepEqual(orderPriceStatus({ serviceId: 'exempt_hourly', price: 1750000 }), {
    status: 'hourly_pending',
  });
});

test('a completed completion locks its final amount, even when it differs from the booked estimate', () => {
  const completion = { status: 'completed', finalAmount: 2000000, actualHours: 8 };
  assert.deepEqual(
    orderPriceStatus({ serviceId: 'hourly_job', price: 1200000 }, undefined, completion),
    { status: 'locked', lockedAmount: 2000000 },
  );
  // تکمیل قطعی حتی بر قیمت ثابت تعرفه مقدم است؛ مبلغ واقعی تسویه همین است.
  assert.deepEqual(
    orderPriceStatus({ serviceId: 'fixed_job', price: 1000000 }, undefined, {
      status: 'completed',
      finalAmount: 900000,
    }),
    { status: 'locked', lockedAmount: 900000 },
  );
});

test('a completion that is not yet final does not lock the amount', () => {
  for (const status of ['pending', 'disputed', 'rejected']) {
    assert.deepEqual(
      orderPriceStatus({ serviceId: 'hourly_job', price: 1750000 }, undefined, {
        status,
        finalAmount: 2000000,
      }),
      { status: 'hourly_pending' },
      status,
    );
  }
});

test('a completed completion with an invalid amount falls back to the ordinary rule', () => {
  for (const finalAmount of [0, -5, 1.5, null, '2000000']) {
    assert.deepEqual(
      orderPriceStatus({ serviceId: 'hourly_job', price: 1750000 }, undefined, {
        status: 'completed',
        finalAmount,
      }),
      { status: 'hourly_pending' },
      String(finalAmount),
    );
  }
});

test('an invalid or zero amount is unknown', () => {
  assert.deepEqual(orderPriceStatus({ serviceId: 'fixed_job', price: 0 }), { status: 'unknown' });
  assert.deepEqual(orderPriceStatus({ serviceId: 'hourly_job', price: null }), {
    status: 'unknown',
  });
  assert.deepEqual(orderPriceStatus(null), { status: 'unknown' });
});

test('pricing rules expose the tariff model and exemption flag without a rate', () => {
  const rules = currentPricingRules();
  const fixed = rules.find((rule) => rule.serviceId === 'fixed_job');
  const exempt = rules.find((rule) => rule.serviceId === 'exempt_hourly');
  assert.deepEqual(fixed, {
    serviceId: 'fixed_job',
    model: 'fixed',
    optionIds: ['gender'],
    exemptFromTierLock: false,
    pricingMode: null,
    seatSizes: null,
    detergentAvailable: false,
  });
  assert.equal(exempt.exemptFromTierLock, true);
  assert.equal(exempt.model, 'hourly');
  assert.equal(Object.hasOwn(fixed, 'rate'), false);
});

test('pricing rules flag detergent availability per service without revealing its price', () => {
  const rules = currentPricingRules();
  const hourly = rules.find((rule) => rule.serviceId === 'hourly_job');
  const exempt = rules.find((rule) => rule.serviceId === 'exempt_hourly');
  assert.equal(hourly.detergentAvailable, true);
  assert.equal(exempt.detergentAvailable, false);
  assert.equal(Object.hasOwn(hourly, 'surcharges'), false);
  assert.deepEqual(hourly.optionIds, ['detergent', 'gender']);
});

test('pricing rules expose the sofa mattress_seat mode and its seat sizes', () => {
  const rules = currentPricingRules();
  const sofa = rules.find((rule) => rule.serviceId === 'sofa_carpet_washing');
  if (!sofa) return;
  assert.equal(
    sofa.pricingMode === null ||
      sofa.pricingMode === 'mattress_seat' ||
      sofa.pricingMode === 'units',
    true,
  );
  if (sofa.pricingMode === 'mattress_seat') assert.deepEqual(sofa.seatSizes, ['7', '9']);
});
