'use strict';
const { randomUUID } = require('node:crypto');

// A sandbox receipt is deliberately separate from paymentStatus, wallets and accounting.
function registerCustomerTrialPayments(app, { store, requireUser, env = process.env }) {
  const accountId = env.PAKSHO_TRIAL_CUSTOMER_ID;
  const orderId = env.PAKSHO_TRIAL_PAYMENT_ORDER_ID;
  const outcome = env.PAKSHO_TRIAL_PAYMENT_OUTCOME;
  if (env.NODE_ENV !== 'test' || env.PAKSHO_SMS_MODE !== 'fake' ||
      env.PAKSHO_TRIAL_CUSTOMER_PAYMENT !== '1' || !!env.KAVENEGAR_API_KEY ||
      !accountId || !orderId || !['APPROVED','DECLINED','CANCELLED'].includes(outcome)) return false;
  let payment = null;
  let receipt = null;
  const reply = (res, status, body) => res.status(status).set('Cache-Control', 'no-store').json(body);
  const fail = (res, status, code) => reply(res,status,{success:false,code});
  function getTrialOrder(req,res) {
    const user = requireUser(req,res);
    if (!user) return null;
    if (user.role !== 'CUSTOMER' || user.id !== accountId) {
      fail(res,404,'ORDER_NOT_FOUND'); return null;
    }
    const order = store.getOrder(orderId);
    if (!order || order.id !== orderId || order.customerId !== user.id) {
      fail(res,404,'ORDER_NOT_FOUND'); return null;
    }
    if (order.status !== 'COMPLETED' || order.paymentStatus !== 'PENDING') {
      fail(res,409,'ORDER_NOT_READY'); return null;
    }
    const completion = store.completionFor(order);
    const amount = completion?.finalAmount;
    const storedUnit = order.pricing?.currencyUnit;
    const currency = storedUnit === 'تومان' ? 'toman' : storedUnit === 'ریال' ? 'rial' : storedUnit;
    if (!Number.isSafeInteger(amount) || amount <= 0 || !['toman','rial'].includes(currency)) {
      fail(res,409,'ORDER_NOT_READY'); return null;
    }
    return {amount,currency};
  }
  function only(body,key) {
    return body && typeof body === 'object' && !Array.isArray(body) &&
      Object.keys(body).length === 1 && Object.hasOwn(body,key) && typeof body[key] === 'string';
  }
  app.post('/api/test-payments/start',(req,res) => {
    const current = getTrialOrder(req,res);
    if (!current) return;
    if (!only(req.body,'orderId')) return fail(res,400,'INVALID_INPUT');
    if (req.body.orderId !== orderId) return fail(res,404,'ORDER_NOT_FOUND');
    if (!payment || (!receipt && (payment.amount !== current.amount || payment.currency !== current.currency))) {
      payment={authority:'TEST-'+randomUUID(),...current};
    }
    return reply(res,200,{success:true,testOnly:true,...payment});
  });
  app.post('/api/test-payments/verify',(req,res) => {
    const current = getTrialOrder(req,res);
    if (!current) return;
    if (!only(req.body,'authority')) return fail(res,400,'INVALID_INPUT');
    if (!payment || req.body.authority !== payment.authority) return fail(res,404,'PAYMENT_NOT_FOUND');
    if (payment.amount !== current.amount || payment.currency !== current.currency) return fail(res,409,'ORDER_CHANGED');
    if (outcome !== 'APPROVED') return fail(res,409,outcome);
    receipt ??= {refId:'TEST-RECEIPT-'+randomUUID(),...current};
    return reply(res,200,{success:true,testOnly:true,...receipt});
  });
  return true;
}
module.exports={registerCustomerTrialPayments};
