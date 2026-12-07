'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
process.env.PAKSHO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
const { normalizeOrderLocation, sameOrderLocation, createOrderLocationStore, bookingMapConfig } = require('./orderLocation');

test('strict numeric coordinates; no sentinel, NaN, infinity, strings or out-of-range values', () => {
  const point = { latitude: 35.1, longitude: 51.2 };
  assert.deepEqual(normalizeOrderLocation(point), point);
  for (const bad of [null, {}, [], {latitude:0,longitude:0}, {latitude:91,longitude:51},
    {latitude:35,longitude:-181}, {latitude:'35',longitude:51}, {latitude:NaN,longitude:51},
    {latitude:Infinity,longitude:51}]) assert.equal(normalizeOrderLocation(bad), null);
  assert.equal(sameOrderLocation(point, { ...point }), true);
  assert.equal(sameOrderLocation(point, null), false);
  assert.equal(sameOrderLocation(point, { latitude:35.2, longitude:51.2 }), false);
  assert.equal(sameOrderLocation(null, null), true);
});

test('coordinates are encrypted separately, cannot overwrite, roll back and cascade with their order', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE orders(id TEXT PRIMARY KEY)');
    const store = createOrderLocationStore(db);
    const point = { latitude: 35.1, longitude: 51.2 };
    db.exec("INSERT INTO orders VALUES ('test-order')");
    assert.equal(store.get('test-order'), null);
    db.exec('BEGIN');
    store.insert('test-order', point);
    db.exec('ROLLBACK');
    assert.equal(store.get('test-order'), null);
    store.insert('test-order', point);
    assert.deepEqual(store.get('test-order'), point);
    const row = db.prepare('SELECT * FROM order_locations').get();
    assert.match(row.encryptedLocation, /^enc:v1:/);
    assert.equal(row.encryptedLocation.includes(JSON.stringify(point)), false);
    assert.throws(() => store.insert('test-order', { latitude: 35.2, longitude: 51.2 }));
    assert.throws(() => store.insert('missing-order', point));
    assert.deepEqual(store.get('test-order'), point);
    db.exec("DELETE FROM orders WHERE id='test-order'");
    assert.equal(store.get('test-order'), null);
  } finally { db.close(); }
});

test('map capability is off by default; only a same-origin path and attribution are accepted', () => {
  const env = {
    PAKSHO_BOOKING_MAP_ENABLED: '1',
    PAKSHO_BOOKING_MAP_TILE_PATH: '/map-tiles/{z}/{x}/{y}.png',
    PAKSHO_BOOKING_MAP_ATTRIBUTION: 'Map source',
    PAKSHO_BOOKING_MAP_ATTRIBUTION_URL: 'https://example.test/credits',
  };
  assert.deepEqual(bookingMapConfig({}), { available: false, storageSupported: true });
  assert.equal(bookingMapConfig(env).available, true);
  for (const path of ['https://example.test/{z}/{x}/{y}.png', '//example.test/{z}/{x}/{y}.png',
    '/tiles/../{z}/{x}/{y}.png', '/tiles/{x}/{y}.png', '/tiles/{z}/{x}/{y}.png?key=x']) {
    assert.equal(bookingMapConfig({ ...env, PAKSHO_BOOKING_MAP_TILE_PATH: path }).available, false);
  }
  assert.equal(bookingMapConfig({ ...env, PAKSHO_BOOKING_MAP_ATTRIBUTION: '' }).available, false);
  assert.equal(bookingMapConfig({ ...env, PAKSHO_BOOKING_MAP_ATTRIBUTION_URL: 'http://example.test' }).available, false);
});
