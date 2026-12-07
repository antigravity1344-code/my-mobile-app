import type { AddressCoordinates } from '../types/booking';

export const TILE_SIZE = 256;
export const MIN_MAP_ZOOM = 10;
export const MAX_MAP_ZOOM = 19;
export const MIN_CONFIRM_ZOOM = 15;
const MAX_MERCATOR_LAT = 85.05112878;
export const DEFAULT_MAP_CENTER: AddressCoordinates = { latitude: 35.6892, longitude: 51.389 };

export function normalizeSelectedLocation(value: unknown): AddressCoordinates | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { latitude, longitude } = value as Partial<AddressCoordinates>;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
      (latitude === 0 && longitude === 0)) return null;
  return { latitude, longitude };
}

export function sameSelectedLocation(a: unknown, b: unknown): boolean {
  const x = normalizeSelectedLocation(a), y = normalizeSelectedLocation(b);
  return x && y ? x.latitude === y.latitude && x.longitude === y.longitude : x === y;
}

export type BookingMapConfig = { tileTemplate: string; attribution: string; attributionUrl: string };

export function readBookingMapConfig(apiBase: string, value: unknown): BookingMapConfig | null {
  if (!value || typeof value !== 'object') return null;
  const map = (value as { success?: unknown; map?: unknown });
  if (map.success !== true || !map.map || typeof map.map !== 'object') return null;
  const { available, tilePath, attribution, attributionUrl } = map.map as Record<string, unknown>;
  if (available !== true || typeof tilePath !== 'string' ||
      !/^\/(?:[A-Za-z0-9_-]+\/)+\{z\}\/\{x\}\/\{y\}\.(?:png|jpg|webp)$/.test(tilePath) ||
      typeof attribution !== 'string' || !attribution.trim() || attribution.length > 200 ||
      typeof attributionUrl !== 'string' || !/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:[/?#]|$)/.test(attributionUrl)) return null;
  // Production uses HTTPS; local loopback is useful for isolated tile fixtures.
  if (!/^(?:https:\/\/[A-Za-z0-9.-]+(?::\d+)?|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)(?:\/[A-Za-z0-9_.~-]+)*\/api$/.test(apiBase)) return null;
  return { tileTemplate: apiBase.slice(0, -4) + tilePath, attribution: attribution.trim(), attributionUrl };
}

function wrap(value: number, period: number): number {
  return ((value % period) + period) % period;
}

export function projectMapPoint(point: AddressCoordinates, zoom: number) {
  const world = TILE_SIZE * 2 ** zoom;
  const lat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, point.latitude)) * Math.PI / 180;
  const y = (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * world;
  return { x: wrap((point.longitude + 180) / 360 * world, world), y: Math.max(0, Math.min(world - 0.000001, y)) };
}

export function moveMapCenter(point: AddressCoordinates, zoom: number, dx: number, dy: number): AddressCoordinates {
  const world = TILE_SIZE * 2 ** zoom;
  const start = projectMapPoint(point, zoom);
  const x = wrap(start.x + dx, world);
  const y = Math.max(0, Math.min(world - 0.000001, start.y + dy));
  return {
    longitude: x / world * 360 - 180,
    latitude: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / world))) * 180 / Math.PI,
  };
}

export function mapViewportTiles(center: AddressCoordinates, zoom: number, width: number, height: number) {
  if (!(width > 0) || !(height > 0)) return [];
  const point = projectMapPoint(center, zoom);
  const left = point.x - width / 2;
  const top = point.y - height / 2;
  const count = 2 ** zoom;
  const tiles: { id: string; x: number; y: number; left: number; top: number; center: boolean }[] = [];
  for (let x = Math.floor(left / TILE_SIZE); x <= Math.floor((left + width - 0.001) / TILE_SIZE); x++) {
    for (let y = Math.max(0, Math.floor(top / TILE_SIZE)); y <= Math.min(count - 1, Math.floor((top + height - 0.001) / TILE_SIZE)); y++) {
      tiles.push({ id: [zoom,x,y].join(':'), x: wrap(x, count), y,
        left: x * TILE_SIZE - left, top: y * TILE_SIZE - top,
        center: x === Math.floor(point.x / TILE_SIZE) && y === Math.floor(point.y / TILE_SIZE) });
    }
  }
  return tiles;
}

export function tileImageUrl(config: BookingMapConfig, zoom: number, x: number, y: number): string {
  return config.tileTemplate.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y));
}

export function canConfirmMapSelection(selected: boolean, centerLoaded: boolean, zoom: number, point: unknown): boolean {
  return selected && centerLoaded && zoom >= MIN_CONFIRM_ZOOM && normalizeSelectedLocation(point) !== null;
}
