import { describe, expect, it } from 'vitest';
import { canConfirmMapSelection, DEFAULT_MAP_CENTER, mapViewportTiles, moveMapCenter,
  normalizeSelectedLocation, projectMapPoint, readBookingMapConfig, sameSelectedLocation, tileImageUrl } from './bookingMapModel';

describe('booking map', () => {
  const point = { latitude: 35.1, longitude: 51.2 };
  it('rejects invalid coordinates and the legacy empty sentinel', () => {
    expect(normalizeSelectedLocation(point)).toEqual(point);
    for (const invalid of [null, { latitude:0, longitude:0 }, { latitude:NaN, longitude:1 }, { latitude:91, longitude:1 }, { latitude:'35', longitude:51 }]) {
      expect(normalizeSelectedLocation(invalid)).toBeNull();
    }
    expect(sameSelectedLocation(point, { ...point })).toBe(true);
    expect(sameSelectedLocation(point, null)).toBe(false);
  });
  it('projects and moves the actual selected point; bounds remain finite', () => {
    const same = moveMapCenter(point, 16, 0, 0);
    expect(same.latitude).toBeCloseTo(point.latitude, 9);
    expect(same.longitude).toBeCloseTo(point.longitude, 9);
    const moved = moveMapCenter(point, 16, 200, -100);
    expect(moved.longitude).toBeGreaterThan(point.longitude);
    expect(moved.latitude).toBeGreaterThan(point.latitude);
    const start = projectMapPoint(point, 16);
    const end = projectMapPoint(moved, 16);
    expect(end.x - start.x).toBeCloseTo(200, 5);
    expect(end.y - start.y).toBeCloseTo(-100, 5);
    const bounded = moveMapCenter(point, 16, 1e9, -1e9);
    expect(Math.abs(bounded.latitude)).toBeLessThan(86);
    expect(bounded.longitude).toBeGreaterThanOrEqual(-180);
    expect(bounded.longitude).toBeLessThan(180);
  });
  it('uses only the explicitly configured same-origin tiles and credits', () => {
    const map = { success:true, map:{ available:true, tilePath:'/map-tiles/{z}/{x}/{y}.png',
      attribution:'Map source', attributionUrl:'https://example.test/credits' } };
    const config = readBookingMapConfig('https://paksho.example/api', map);
    expect(config).not.toBeNull();
    expect(tileImageUrl(config!, 16, 100, 200)).toBe('https://paksho.example/map-tiles/16/100/200.png');
    expect(readBookingMapConfig('https://paksho.example/api', { success:true,map:{ ...map.map, tilePath:'//other.example/{z}/{x}/{y}.png' } })).toBeNull();
    expect(readBookingMapConfig('http://paksho.example/api', map)).toBeNull();
    expect(readBookingMapConfig('https://paksho.example/api', { success:true,map:{ ...map.map, available:false } })).toBeNull();
    expect(readBookingMapConfig('https://paksho.example/api', {})).toBeNull();
  });
  it('covers the viewport with real tile coordinates and gates explicit confirmation', () => {
    const tiles = mapViewportTiles(point, 16, 360, 500);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.filter(t=>t.center)).toHaveLength(1);
    expect(tiles.every(t=>t.x>=0&&t.x<2**16&&t.y>=0&&t.y<2**16)).toBe(true);
    expect(canConfirmMapSelection(false,true,16,DEFAULT_MAP_CENTER)).toBe(false);
    expect(canConfirmMapSelection(true,false,16,point)).toBe(false);
    expect(canConfirmMapSelection(true,true,12,point)).toBe(false);
    expect(canConfirmMapSelection(true,true,16,point)).toBe(true);
  });
});
