'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { seedCommittedPolicy } = require('./pricing/tariffPublication');
process.env.NODE_ENV = 'test';
process.env.PAKSHO_PRICING_MODE = 'server';
process.env.PAKSHO_QUOTE_SECRET = 'isolated-location-test-quote';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-location-tariff-'));
process.env.PAKSHO_TARIFF_FILE = path.join(tmp, 'tariff.json');
const { createTestHarness, request } = require('./testAuthHarness');

test('chosen point survives a real isolated order, duplicate retry and authorized views only', async t => {
  const seeded = seedCommittedPolicy(process.env, {
    companyId: 'company-location-test', currencyUnit: 'toman',
    versions: [{ id:'loc-test', status:'published', validFrom:'2020-01-01T00:00:00.000Z',
      validTo:'2099-01-01T00:00:00.000Z', services:{ fixed:{ model:'fixed', rate:1000 } } }],
  });
  assert.ok(seeded.ok);
  const harness = createTestHarness('paksho-order-location-');
  t.after(() => { harness.close(); fs.rmSync(tmp, { recursive:true, force:true }); });
  const server = await harness.serverFor(t);
  const mapFolder = path.join(tmp, 'tiles', '16', '40000');
  fs.mkdirSync(mapFolder, { recursive:true });
  fs.writeFileSync(path.join(mapFolder, '20000.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=', 'base64'));
  const mapEnv = {
    PAKSHO_BOOKING_MAP_ENABLED:'1',
    PAKSHO_BOOKING_MAP_TILE_DIR:path.join(tmp, 'tiles'),
    PAKSHO_BOOKING_MAP_ATTRIBUTION:'Synthetic test fixture',
    PAKSHO_BOOKING_MAP_ATTRIBUTION_URL:'https://example.test/credits',
  };
  const oldMapEnv = Object.fromEntries(Object.keys(mapEnv).map(key => [key, process.env[key]]));
  t.after(() => { for (const [key, value] of Object.entries(oldMapEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  } });
  Object.assign(process.env, mapEnv);
  const config = await request(server, { pathname:'/api/booking-map' });
  assert.equal(config.json.map.available, true);
  assert.equal((await request(server, { pathname:'/api/booking-map/tiles/16/40000/20000.png' })).status, 200);
  assert.equal((await request(server, { pathname:'/api/booking-map/tiles/16/65536/20000.png' })).status, 404);
  process.env.PAKSHO_BOOKING_MAP_ENABLED = '0';
  assert.equal((await request(server, { pathname:'/api/booking-map/tiles/16/40000/20000.png' })).status, 404);
  const customer = await harness.login(server, '09120000971');
  const other = await harness.login(server, '09120000972');
  const workerLogin = await harness.login(server, '09120000973', 'WORKER');
  const worker = harness.store.getUser(workerLogin.user.id);
  worker.status = 'APPROVED';
  harness.store.updateUser(worker);

  const indexFile = path.join(tmp, 'address-index.json');
  fs.writeFileSync(indexFile, JSON.stringify({
    version:1, bounds:[51.1,35.0,51.3,35.2], names:['Test street','Test area'],
    roads:[[0,51.19,35.1,51.21,35.1]], places:[[1,51.2,35.101]],
  }));
  const oldAddressIndex = process.env.PAKSHO_BOOKING_ADDRESS_INDEX;
  t.after(() => {
    if (oldAddressIndex === undefined) delete process.env.PAKSHO_BOOKING_ADDRESS_INDEX;
    else process.env.PAKSHO_BOOKING_ADDRESS_INDEX = oldAddressIndex;
  });
  process.env.PAKSHO_BOOKING_ADDRESS_INDEX = indexFile;
  const reverse = (token, body) => request(server, { method:'POST', pathname:'/api/booking-map/reverse', token, body });
  const publicPoint = {latitude:35.1,longitude:51.2};
  assert.equal((await reverse(undefined, publicPoint)).status,401);
  assert.equal((await reverse(workerLogin.token, publicPoint)).status,403);
  assert.equal((await reverse(customer.token, {latitude:100,longitude:51.2})).status,400);
  assert.equal((await reverse(customer.token, publicPoint)).json.suggestion,null);
  process.env.PAKSHO_BOOKING_MAP_ENABLED = '1';
  const address = await reverse(customer.token, publicPoint);
  assert.equal(address.status,200);
  assert.deepEqual(address.json.suggestion,{street:'Test street',nearbyArea:'Test area',distanceMeters:0,approximate:true});
  assert.equal((await reverse(customer.token,{latitude:35.2,longitude:51.3})).json.suggestion,null);
  process.env.PAKSHO_BOOKING_MAP_ENABLED = '0';
  const admin = await harness.adminLogin(server);
  const quote = await request(server, { method:'POST', pathname:'/api/pricing/quote', token:customer.token, body:{ serviceId:'fixed' } });
  assert.equal(quote.status, 200);
  const point = { latitude:35.1, longitude:51.2 };
  const body = { serviceId:'fixed', serviceTitle:'خدمت آزمایشی', address:'محله، نشانی آزمایشی',
    date:'1405-01-01', time:'10:00', quoteToken:quote.json.quote.quoteToken,
    confirmedTotal:quote.json.quote.total, clientRequestId:'location-test-01', orderLocation:point };
  const place = data => request(server, { method:'POST', pathname:'/api/orders', token:customer.token, body:data });
  const invalid = await place({ ...body, orderLocation:{ latitude:100,longitude:51.2 } });
  assert.equal(invalid.status, 400);
  const created = await place(body);
  assert.equal(created.status, 200);
  const id = created.json.order.id;
  assert.deepEqual(created.json.order.orderLocation, point);
  assert.equal(Object.hasOwn(harness.store.getOrder(id), 'orderLocation'), false);
  assert.deepEqual(harness.store.orderLocationFor(id), point);
  const retry = await place(body);
  assert.equal(retry.status, 200);
  assert.equal(retry.json.order.id, id);
  assert.deepEqual(retry.json.order.orderLocation, point);
  const conflict = await place({ ...body, orderLocation:{ latitude:35.2,longitude:51.2 } });
  assert.equal(conflict.status, 409);
  const own = await request(server, { pathname:'/api/orders', token:customer.token });
  assert.deepEqual(own.json.orders.find(o=>o.id===id).orderLocation, point);
  const unrelated = await request(server, { pathname:'/api/orders', token:other.token });
  assert.equal(unrelated.json.orders.some(o=>o.id===id), false);
  const open = await request(server, { pathname:'/api/orders/available', token:workerLogin.token });
  assert.equal(open.status, 200);
  assert.ok(open.json.orders.some(o=>o.id===id));
  assert.equal(Object.hasOwn(open.json.orders.find(o=>o.id===id), 'orderLocation'), false);
  const publicTrack = await request(server, { pathname:'/api/track/'+encodeURIComponent(id) });
  assert.equal(publicTrack.status, 200);
  assert.equal(Object.hasOwn(publicTrack.json.order, 'orderLocation'), false);
  const accepted = await request(server, { method:'PUT', pathname:'/api/orders/'+encodeURIComponent(id)+'/accept',
    token:workerLogin.token, body:{} });
  assert.equal(accepted.status, 200);
  assert.deepEqual(accepted.json.order.orderLocation, point);
  const assigned = await request(server, { pathname:'/api/orders', token:workerLogin.token });
  assert.deepEqual(assigned.json.orders.find(o=>o.id===id).orderLocation, point);
  const adminOrders = await request(server, { pathname:'/api/admin/orders', token:admin });
  assert.equal(adminOrders.status, 200);
  assert.deepEqual(adminOrders.json.orders.find(o=>o.id===id).orderLocation, point);
  // A historical worker's raw order must never disclose its exact location.
  const history = harness.store.getOrder(id);
  history.status = 'COMPLETED';
  harness.store.updateOrder(history);
  const completed = await request(server, { pathname:'/api/orders', token:workerLogin.token });
  assert.equal(Object.hasOwn(completed.json.orders.find(o=>o.id===id), 'orderLocation'), false);
  const old = await place({ ...body, clientRequestId:'location-test-old', orderLocation:undefined });
  assert.equal(old.status, 200);
  assert.equal(Object.hasOwn(old.json.order, 'orderLocation'), false);
});
