'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createTestHarness } = require('./testAuthHarness');
const { submitAndReviewWorkerDocuments } = require('./testWorkerIdentityFixtures');

const harness = createTestHarness('paksho-commission-lock-');
const { store, request } = harness;
assert.equal(store.completionPolicy.publish({
  mode: 'worker_only', expectedVersion: store.completionPolicy.read().version,
}).code, 'ok');

after(() => harness.close());

const FULL_ADDRESS = 'محله آزمایشی، خیابان آزمون، پلاک ۲۴';
let phoneSequence = 9100;
const nextPhone = () => '0912' + String(phoneSequence++).padStart(7, '0');

async function actors(server) {
  const customer = await harness.login(server, nextPhone());
  const worker = await harness.login(server, nextPhone(), 'WORKER');
  const adminToken = await harness.adminLogin(server);
  await submitAndReviewWorkerDocuments(request, server, worker, adminToken);
  assert.equal((await request(server, {
    method: 'PUT', pathname: '/api/admin/users/' + worker.user.id + '/status', token: adminToken,
    body: { status: 'APPROVED' },
  })).status, 200);
  return { customer, worker, adminToken };
}

async function createPending(server, customer) {
  const created = await request(server, {
    method: 'POST', pathname: '/api/orders', token: customer.token,
    body: {
      serviceTitle: 'خدمت آزمایشی قفل کمیسیون', customerName: 'مشتری آزمایشی',
      address: FULL_ADDRESS, date: '۱۴۰۵/۰۷/۲۰', time: 'صبح', price: 200000,
      pricing: { total: 200000 },
    },
  });
  assert.equal(created.status, 200);
  return created.json.order.id;
}

async function createAndAccept(server, customer, worker) {
  const orderId = await createPending(server, customer);
  const accepted = await request(server, {
    method: 'PUT', pathname: '/api/orders/' + orderId + '/accept', token: worker.token, body: {},
  });
  assert.equal(accepted.status, 200);
  return orderId;
}

function completionBody(orderId) {
  const order = store.getOrder(orderId);
  return {
    acceptanceKey: store.completionAcceptanceKey(order),
    actualHours: Number(order.durationHours) > 0 ? Number(order.durationHours) : null,
    finalAmount: order.price,
  };
}

test('successful acceptance locks commission policy; later admin changes do not rewrite it', async (t) => {
  const server = await harness.serverFor(t);
  const { customer, worker, adminToken } = await actors(server);
  const orderId = await createAndAccept(server, customer, worker);
  const locked = store.orderCommissionLock.readCurrent(store.getOrder(orderId));
  assert.equal(locked.rateBps, 2500);
  assert.equal(locked.policyVersion, 0);
  assert.equal(locked.rules.baseWage, true);
  assert.equal(locked.rules.tools, false);

  const laterRules = { baseWage: true, overtime: true, tools: true, ancillary: true, goldenPremium: true };
  const changed = await request(server, {
    method: 'PUT', pathname: '/api/admin/commission-policy', token: adminToken,
    body: { ratePercent: 40, expectedVersion: 0, rules: laterRules },
  });
  assert.equal(changed.status, 200);
  assert.equal(store.commissionPolicy.read().ratePercent, 40);
  assert.deepEqual(store.commissionPolicy.read().rules, laterRules);

  const completeBody = completionBody(orderId);
  const completed = await request(server, {
    method: 'PUT', pathname: '/api/orders/' + orderId + '/complete', token: worker.token, body: completeBody,
  });
  assert.equal(completed.status, 200);
  const snapshot = store.workerWallet.read(worker.user.id).transactions.find(row => row.orderId === orderId);
  assert.equal(snapshot.ratePercent, 25);
  assert.equal(snapshot.commissionAmount, 50000);
  assert.equal(snapshot.netAmount, 150000);

  const again = await request(server, {
    method: 'PUT', pathname: '/api/orders/' + orderId + '/complete', token: worker.token, body: completeBody,
  });
  assert.equal(again.status, 200);
  const commissions = store.workerWallet.read(worker.user.id).transactions.filter(row => row.orderId === orderId && row.type === 'COMMISSION');
  assert.equal(commissions.length, 1);
});

test('admin assignment locks the current rate, version and component rules', async (t) => {
  const server = await harness.serverFor(t);
  const { customer, worker, adminToken } = await actors(server);
  const policy = store.commissionPolicy.read();
  const orderId = await createPending(server, customer);
  const assigned = await request(server, {
    method: 'PUT', pathname: '/api/admin/orders/' + orderId, token: adminToken,
    body: { cleanerId: worker.user.id },
  });
  assert.equal(assigned.status, 200);
  const order = store.getOrder(orderId);
  const lock = store.orderCommissionLock.readCurrent(order);
  assert.equal(lock.workerId, worker.user.id);
  assert.equal(lock.policyVersion, policy.version);
  assert.equal(lock.rateBps, Math.round(policy.ratePercent * 100));
  assert.deepEqual(lock.rules, policy.rules);
  assert.equal(store.listOrderEvents(orderId).filter(event => event.kind === 'ORDER_ACCEPTED').length, 1);
});

test('a failed commission-lock insert rolls back worker and admin acceptance atomically', async (t) => {
  const server = await harness.serverFor(t);
  const { customer, worker, adminToken } = await actors(server);
  const adminOrderId = await createPending(server, customer);
  const workerOrderId = await createPending(server, customer);
  const db = new DatabaseSync(process.env.PAKSHO_SQLITE_PATH);
  t.after(() => db.close());
  db.exec(`
    CREATE TRIGGER commission_lock_failure
    BEFORE INSERT ON order_commission_locks
    BEGIN SELECT RAISE(ABORT, 'synthetic commission lock failure'); END;
  `);
  try {
    const adminResult = await request(server, {
      method: 'PUT', pathname: '/api/admin/orders/' + adminOrderId, token: adminToken,
      body: { cleanerId: worker.user.id },
    });
    assert.equal(adminResult.status, 500);
    const workerResult = await request(server, {
      method: 'PUT', pathname: '/api/orders/' + workerOrderId + '/accept', token: worker.token, body: {},
    });
    assert.equal(workerResult.status, 500);
    for (const orderId of [adminOrderId, workerOrderId]) {
      const order = store.getOrder(orderId);
      assert.equal(order.status, 'PENDING');
      assert.equal(order.cleanerId, null);
      assert.equal(order.acceptedAt, null);
      assert.equal(store.listOrderEvents(orderId).filter(event => event.kind === 'ORDER_ACCEPTED').length, 0);
      assert.equal(store.orderCommissionLock.readCurrent(order), null);
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_commission_locks WHERE orderId IN (?, ?)')
      .get(adminOrderId, workerOrderId).n, 0);
  } finally {
    db.exec('DROP TRIGGER commission_lock_failure');
  }
});

test('accepted orders without a stored lock keep the previous tools exclusion and are not migrated', async (t) => {
  const server = await harness.serverFor(t);
  const { customer, worker } = await actors(server);
  const orderId = 'UNLOCKED-INFLIGHT-' + Date.now();
  store.createOrder({
    id: orderId, customerId: customer.user.id, customerName: 'مشتری آزمایشی',
    customerPhone: store.getUser(customer.user.id).phone, serviceTitle: 'خدمت جاری بدون قفل',
    address: FULL_ADDRESS, date: '۱۴۰۵/۰۷/۲۰', time: 'صبح', price: 750000, durationHours: 2,
    status: 'ACCEPTED', cleanerId: worker.user.id, cleanerName: 'متخصص آزمایشی',
    cleanerPhone: store.getUser(worker.user.id).phone, createdAt: new Date().toISOString(),
    pricing: {
      source: 'server', currencyUnit: 'تومان', options: { tools: true },
      surcharges: [{ id: 'tools', amount: 250000 }],
    },
  });
  assert.equal(store.orderCommissionLock.readCurrent(store.getOrder(orderId)), null);
  const live = store.commissionPolicy.read();
  const completed = await request(server, {
    method: 'PUT', pathname: '/api/orders/' + orderId + '/complete', token: worker.token, body: completionBody(orderId),
  });
  assert.equal(completed.status, 200);
  const snapshot = store.workerWallet.read(worker.user.id).transactions.find(row => row.orderId === orderId);
  const expectedFee = Number((BigInt(500000) * BigInt(Math.round(live.ratePercent * 100)) + 5000n) / 10000n);
  assert.equal(snapshot.ratePercent, live.ratePercent);
  assert.equal(snapshot.commissionBaseAmount, 500000);
  assert.equal(snapshot.commissionAmount, expectedFee);
  assert.equal(store.orderCommissionLock.readCurrent(store.getOrder(orderId)), null);
});

test('historical commission snapshots stay immutable after a later policy change', async (t) => {
  const server = await harness.serverFor(t);
  const { customer, worker, adminToken } = await actors(server);
  const orderId = await createAndAccept(server, customer, worker);
  assert.equal((await request(server, {
    method: 'PUT', pathname: '/api/orders/' + orderId + '/complete', token: worker.token, body: completionBody(orderId),
  })).status, 200);
  const before = store.workerWallet.read(worker.user.id).transactions.find(row => row.orderId === orderId);
  assert.equal((await request(server, {
    method: 'PUT', pathname: '/api/admin/commission-policy', token: adminToken,
    body: { ratePercent: 10, expectedVersion: store.commissionPolicy.read().version },
  })).status, 200);
  const after = store.workerWallet.read(worker.user.id).transactions.find(row => row.orderId === orderId);
  assert.deepEqual(after, before);

  const db = new DatabaseSync(process.env.PAKSHO_SQLITE_PATH);
  t.after(() => db.close());
  assert.throws(() => db.exec(`UPDATE worker_commission_snapshots SET rateBps = 1 WHERE orderId = '${orderId}'`));
  assert.throws(() => db.exec(`DELETE FROM order_commission_locks WHERE orderId = '${orderId}'`));
});
