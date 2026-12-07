'use strict';

const { encryptString, decryptString } = require('./fieldCrypto');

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

// A licensed, approved source must be served from the same origin as Paksho.
// No direct third-party tile requests, public OSM fallback or API keys in the app.
function bookingMapConfig(env = process.env) {
  const disabled = { available: false, storageSupported: true };
  if (env.PAKSHO_BOOKING_MAP_ENABLED !== '1') return disabled;
  const tilePath = env.PAKSHO_BOOKING_MAP_TILE_PATH || '';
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

module.exports = { normalizeOrderLocation, sameOrderLocation, createOrderLocationStore, bookingMapConfig };
