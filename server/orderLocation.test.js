'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
process.env.PAKSHO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
const { normalizeOrderLocation, sameOrderLocation, createOrderLocationStore, bookingMapConfig, readLocalBookingMapTile } = require('./orderLocation');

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

test('optional local tiles are bounded, same-origin and cannot escape the configured directory', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-map-fixture-'));
  try {
    const dir = path.join(tmp, 'tiles');
    const folder = path.join(dir, '16', '40000');
    fs.mkdirSync(folder, { recursive:true });
    // Synthetic delivery fixture only, not geographical imagery.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=', 'base64');
    fs.writeFileSync(path.join(folder, '20000.png'), png);
    fs.writeFileSync(path.join(folder, '20001.png'), Buffer.alloc(40));
    fs.writeFileSync(path.join(folder, '20002.png'), Buffer.alloc(1024 * 1024 + 1));
    const env = {
      PAKSHO_BOOKING_MAP_ENABLED:'1',
      PAKSHO_BOOKING_MAP_TILE_DIR:dir,
      PAKSHO_BOOKING_MAP_ATTRIBUTION:'Synthetic test fixture',
      PAKSHO_BOOKING_MAP_ATTRIBUTION_URL:'https://example.test/credits',
    };
    assert.equal(bookingMapConfig(env).tilePath, '/api/booking-map/tiles/{z}/{x}/{y}.png');
    const point = { z:'16', x:'40000', tile:'20000.png' };
    assert.deepEqual(await readLocalBookingMapTile(point, env), png);
    assert.equal(await readLocalBookingMapTile(point, { ...env, PAKSHO_BOOKING_MAP_ENABLED:'0' }), null);
    assert.equal(bookingMapConfig({ ...env, PAKSHO_BOOKING_MAP_TILE_DIR:path.join(tmp, 'missing') }).available, false);
    assert.equal(bookingMapConfig({ ...env, PAKSHO_BOOKING_MAP_TILE_DIR:'relative' }).available, false);
    for (const bad of [{ z:'9' }, { z:'20' }, { x:'65536' }, { x:'..' }, { tile:'65536.png' },
      { tile:'../20000.png' }, { tile:'20000.jpg' }, { tile:'20001.png' }, { tile:'20002.png' }, { tile:'20003.png' }]) {
      assert.equal(await readLocalBookingMapTile({ ...point, ...bad }, env), null);
    }
    const outside = path.join(tmp, 'outside.png');
    fs.writeFileSync(outside, png);
    if (process.platform !== 'win32') {
      fs.symlinkSync(outside, path.join(folder, '20004.png'));
      assert.equal(await readLocalBookingMapTile({ ...point, tile:'20004.png' }, env), null);
    }
  } finally { fs.rmSync(tmp, { recursive:true, force:true }); }
});
