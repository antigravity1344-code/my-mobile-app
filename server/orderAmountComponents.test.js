'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { deriveComponents, commissionBaseFromComponents, buildQuoteAmountComponents } = require('./orderAmountComponents');

test('quote split keeps base wage, tools, ancillary and golden premium apart', () => {
  const components = buildQuoteAmountComponents({
    priced: {
      breakdown: [
        { kind: 'base', amount: 130000 },
        { kind: 'surcharge', id: 'tools', amount: 250000 },
        { kind: 'surcharge', id: 'detergent', amount: 80000 },
      ],
    },
    direct: { basisPoints: 13000 },
    plainBase: 100000,
  });
  assert.deepEqual(components, {
    baseWage: 100000, overtime: 0, tools: 250000, ancillary: 80000, goldenPremium: 30000,
  });
});

test('orders without stored components still split tools and ancillary out of base wage', () => {
  const components = deriveComponents({
    price: 950000,
    durationHours: 4,
    pricing: {
      source: 'server',
      extraHourlyRate: 250000,
      options: { tools: true },
      surcharges: [{ id: 'tools', amount: 250000 }, { id: 'detergent', amount: 150000 }],
    },
  }, { actualHours: 5, finalAmount: 1200000 });
  assert.deepEqual(components, {
    baseWage: 550000, overtime: 250000, tools: 250000, ancillary: 150000, goldenPremium: 0,
  });
});

test('default rules commission only locked base wage and never exceed the final amount', () => {
  const components = deriveComponents({
    price: 460000,
    durationHours: 2,
    pricing: {
      amountComponents: { baseWage: 100000, overtime: 0, tools: 250000, ancillary: 80000, goldenPremium: 30000 },
      extraHourlyRate: 50000,
    },
  }, { actualHours: 3, finalAmount: 510000 });
  assert.equal(components.overtime, 50000);
  assert.equal(commissionBaseFromComponents(components, {
    baseWage: true, overtime: false, tools: false, ancillary: false, goldenPremium: false,
  }, 510000), 100000);
  assert.equal(commissionBaseFromComponents(components, {
    baseWage: true, overtime: false, tools: false, ancillary: false, goldenPremium: false,
  }, 80000), 80000);
});

test('locked orders use only the approved extension amount and otherwise keep overtime at zero', () => {
  const order = {
    price: 460000,
    durationHours: 2,
    pricing: {
      amountComponents: { baseWage: 100000, overtime: 0, tools: 250000, ancillary: 80000, goldenPremium: 30000 },
      extraHourlyRate: 50000,
    },
  };
  const withoutApproval = deriveComponents(order, { actualHours: 3, finalAmount: 510000 }, { commissionLocked: true });
  assert.equal(withoutApproval.overtime, 0);
  assert.equal(commissionBaseFromComponents(withoutApproval, {
    baseWage: true, overtime: true, tools: false, ancillary: false, goldenPremium: false,
  }, 510000), 100000);
  const approved = deriveComponents(order, {
    actualHours: 4, finalAmount: 510000, approvedOvertimeAmount: 50000,
  }, { commissionLocked: true });
  assert.equal(approved.overtime, 50000);
  assert.equal(commissionBaseFromComponents(approved, {
    baseWage: true, overtime: true, tools: false, ancillary: false, goldenPremium: false,
  }, 120000), 120000);
});

test('approved extension amount follows the finalized total and is not recalculated from reported hours', () => {
  const components = deriveComponents({
    price: 950000,
    durationHours: 4,
    pricing: {
      amountComponents: { baseWage: 800000, overtime: 0, tools: 0, ancillary: 150000, goldenPremium: 0 },
      extraHourlyRate: 250000,
    },
  }, { actualHours: 4, finalAmount: 1200000, approvedOvertimeAmount: 250000 });
  assert.deepEqual(components, {
    baseWage: 800000, overtime: 250000, tools: 0, ancillary: 150000, goldenPremium: 0,
  });
  assert.equal(commissionBaseFromComponents(components, {
    baseWage: true, overtime: true, tools: false, ancillary: false, goldenPremium: false,
  }, 1200000), 1050000);
});
