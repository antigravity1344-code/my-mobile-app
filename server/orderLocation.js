'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { encryptString, decryptString } = require('./fieldCrypto');
const LOCAL_TILE_PATH = '/api/booking-map/tiles/{z}/{x}/{y}.png';
const MAX_TILE_BYTES = 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// The existing client uses 0,0 as "no location". Never turn it into a real pin.
function normalizeOrderLocation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { latitude, longitude } = value;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
      (latitude === 0 && longitude === 0)) return null;
  return { latitude, longitude };
}

function sameOrderLocation(a, b) {
  return a === null || b === null ? a === b :
    a.latitude === b.latitude && a.longitude === b.longitude;
}

// Kept out of generic order rows: precise positions must not leak via spread
// operators, public tracking, open jobs, historical worker views or logs.
function createOrderLocationStore(database) {
  database.exec('CREATE TABLE IF NOT EXISTS order_locations (' +
    'orderId TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, ' +
    'encryptedLocation TEXT NOT NULL)');
  const write = database.prepare('INSERT INTO order_locations (orderId, encryptedLocation) VALUES (?, ?)');
  const read = database.prepare('SELECT encryptedLocation FROM order_locations WHERE orderId = ?');
  return {
    insert(orderId, value) {
      const location = normalizeOrderLocation(value);
      if (!location) throw new Error('INVALID_ORDER_LOCATION');
      write.run(orderId, encryptString(JSON.stringify(location)));
    },
    get(orderId) {
      const row = read.get(orderId);
      if (!row) return null;
      const location = normalizeOrderLocation(JSON.parse(decryptString(row.encryptedLocation)));
      if (!location) throw new Error('INVALID_STORED_ORDER_LOCATION');
      return location;
    },
  };
}

// An operator-controlled directory of licensed, pre-rendered PNG tiles.
// Never download tiles on demand and never forward a customer's position to a third party.
function localMapRoot(env) {
  const dir = env.PAKSHO_BOOKING_MAP_TILE_DIR;
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) return null;
  try {
    const real = fs.realpathSync(dir);
    return real !== path.parse(real).root && fs.statSync(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

// A licensed, approved source must be served from the same origin as Paksho.
// No direct third-party tile requests, public OSM fallback or API keys in the app.
function bookingMapConfig(env = process.env) {
  const disabled = { available: false, storageSupported: true };
  if (env.PAKSHO_BOOKING_MAP_ENABLED !== '1') return disabled;
  const localConfigured = Boolean(env.PAKSHO_BOOKING_MAP_TILE_DIR);
  if (localConfigured && !localMapRoot(env)) return disabled;
  const tilePath = localConfigured ? LOCAL_TILE_PATH : env.PAKSHO_BOOKING_MAP_TILE_PATH || '';
  if (!localConfigured && tilePath === LOCAL_TILE_PATH) return disabled;
  const attribution = (env.PAKSHO_BOOKING_MAP_ATTRIBUTION || '').trim();
  const attributionUrl = (env.PAKSHO_BOOKING_MAP_ATTRIBUTION_URL || '').trim();
  if (!/^\/(?:[A-Za-z0-9_-]+\/)+\{z\}\/\{x\}\/\{y\}\.(?:png|jpg|webp)$/.test(tilePath) ||
      !attribution || attribution.length > 200) return disabled;
  try {
    const url = new URL(attributionUrl);
    if (url.protocol !== 'https:' || url.username || url.password) return disabled;
  } catch {
    return disabled;
  }
  return { available: true, storageSupported: true, tilePath, attribution, attributionUrl };
}

// Read one bounded, validated raster tile. No user identity, precise coordinates,
// outgoing requests, arbitrary filesystem paths, or request details in application logs.
async function readLocalBookingMapTile(params, env = process.env) {
  if (!bookingMapConfig(env).available || !env.PAKSHO_BOOKING_MAP_TILE_DIR) return null;
  const root = localMapRoot(env);
  if (!root || !params || typeof params.z !== 'string' || typeof params.x !== 'string' ||
      typeof params.tile !== 'string' || !/^(?:1[0-9])$/.test(params.z) ||
      !/^(?:0|[1-9]\d{0,5})$/.test(params.x) || !/^(?:0|[1-9]\d{0,5})\.png$/.test(params.tile)) return null;
  const count = 2 ** Number(params.z);
  const x = Number(params.x), y = Number(params.tile.slice(0, -4));
  if (x >= count || y >= count) return null;
  const candidate = path.join(root, params.z, params.x, params.tile);
  let file;
  try {
    const real = await fs.promises.realpath(candidate);
    if (!real.startsWith(root + path.sep)) return null;
    file = await fs.promises.open(real, 'r');
    const info = await file.stat();
    if (!info.isFile() || info.size < 24 || info.size > MAX_TILE_BYTES) return null;
    // Bounded read even if the file is replaced or grows while being read.
    const content = Buffer.alloc(info.size);
    const { bytesRead } = await file.read(content, 0, info.size, 0);
    if (bytesRead !== info.size || !content.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
    return content;
  } catch {
    return null;
  } finally {
    if (file) await file.close().catch(() => {});
  }
}

module.exports = { normalizeOrderLocation, sameOrderLocation, createOrderLocationStore, bookingMapConfig, readLocalBookingMapTile };
