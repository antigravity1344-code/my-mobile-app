'use strict';

function safeAmount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function surchargeAmount(pricing, predicate) {
  if (!pricing || !Array.isArray(pricing.surcharges)) return 0;
  return pricing.surcharges.reduce((total, line) => {
    if (!line || !predicate(line) || !Number.isSafeInteger(line.amount) || line.amount < 0) return total;
    return total + line.amount;
  }, 0);
}

function approvedOvertimeAmount(completion) {
  const approvedAmount = completion && completion.approvedOvertimeAmount;
  return Number.isSafeInteger(approvedAmount) && approvedAmount >= 0 ? approvedAmount : null;
}

function overtimeAmount(order, completion) {
  const approvedAmount = approvedOvertimeAmount(completion);
  if (approvedAmount !== null) return approvedAmount;
  const rate = order && order.pricing && order.pricing.extraHourlyRate;
  const booked = Number(order && order.durationHours);
  const actual = completion && completion.actualHours;
  if (!Number.isSafeInteger(rate) || rate <= 0 || !Number.isFinite(booked) || booked <= 0) return 0;
  if (!Number.isFinite(actual) || actual <= booked) return 0;
  const extraHours = actual - booked;
  const amount = Math.round(extraHours * rate);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}

function lockedOvertimeAmount(completion) {
  const approvedAmount = approvedOvertimeAmount(completion);
  return approvedAmount === null ? 0 : approvedAmount;
}

function storedComponents(pricing) {
  const stored = pricing && pricing.amountComponents;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  const keys = ['baseWage', 'overtime', 'tools', 'ancillary', 'goldenPremium'];
  const components = {};
  for (const key of keys) {
    if (!Number.isSafeInteger(stored[key]) || stored[key] < 0) return null;
    components[key] = stored[key];
  }
  return components;
}

function deriveComponents(order, completion, options) {
  const overtime = options && options.commissionLocked === true
    ? lockedOvertimeAmount(completion)
    : overtimeAmount(order, completion);
  const stored = storedComponents(order && order.pricing);
  if (stored) {
    return { ...stored, overtime };
  }
  const pricing = order && order.pricing;
  const tools = pricing && pricing.options && pricing.options.tools === true
    ? surchargeAmount(pricing, line => line.id === 'tools')
    : 0;
  const ancillary = surchargeAmount(pricing, line => line.id !== 'tools');
  const quotedTotal = pricing && Number.isSafeInteger(pricing.subtotal)
    ? pricing.subtotal
    : safeAmount(order && order.price);
  return {
    baseWage: Math.max(0, quotedTotal - tools - ancillary),
    overtime,
    tools,
    ancillary,
    goldenPremium: 0,
  };
}

function commissionBaseFromComponents(components, rules, finalAmount) {
  if (!Number.isSafeInteger(finalAmount) || finalAmount < 0) return 0;
  const eligible =
    (rules.baseWage ? components.baseWage : 0) +
    (rules.overtime ? components.overtime : 0) +
    (rules.tools ? components.tools : 0) +
    (rules.ancillary ? components.ancillary : 0) +
    (rules.goldenPremium ? components.goldenPremium : 0);
  return Math.max(0, Math.min(finalAmount, eligible));
}

function buildQuoteAmountComponents({ priced, direct, plainBase }) {
  const baseAfter = Array.isArray(priced.breakdown)
    ? (priced.breakdown.find(line => line && line.kind === 'base') || {}).amount
    : priced.subtotal;
  const tools = Array.isArray(priced.breakdown)
    ? priced.breakdown.filter(line => line && line.kind === 'surcharge' && line.id === 'tools')
      .reduce((total, line) => total + safeAmount(line.amount), 0)
    : 0;
  const ancillary = Array.isArray(priced.breakdown)
    ? priced.breakdown.filter(line => line && (line.kind === 'surcharge' || line.kind === 'factor') && line.id !== 'tools')
      .reduce((total, line) => total + (Number.isSafeInteger(line.amount) ? line.amount : 0), 0)
    : 0;
  const golden = Boolean(direct);
  const unmultiplied = Number.isSafeInteger(plainBase) ? plainBase : safeAmount(baseAfter);
  const multiplied = safeAmount(baseAfter);
  return {
    baseWage: golden ? unmultiplied : multiplied,
    overtime: 0,
    tools,
    ancillary: Math.max(0, ancillary),
    goldenPremium: golden ? Math.max(0, multiplied - unmultiplied) : 0,
  };
}

module.exports = {
  deriveComponents,
  commissionBaseFromComponents,
  buildQuoteAmountComponents,
  overtimeAmount,
};
