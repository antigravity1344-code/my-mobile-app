import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Preview from './previewRuntime';
let runtime: typeof Preview;
beforeEach(async()=>{
  vi.resetModules();
  vi.stubGlobal('__DEV__',true);
  vi.stubEnv('EXPO_PUBLIC_PAKSHO_UI_PREVIEW','1');
  vi.stubEnv('EXPO_PUBLIC_PAKSHO_MAP_FIXTURE','1');
  vi.stubEnv('EXPO_PUBLIC_API_URL','http://127.0.0.1:8091/api');
  runtime=await import('./previewRuntime');
});
afterEach(()=>{
  runtime.endPreview();
  vi.unstubAllEnvs();vi.unstubAllGlobals();
});
describe('explicit synthetic map fixture gate',()=>{
  it('only provides local fixture config in active development preview',async()=>{
    const fetchSpy=vi.fn();vi.stubGlobal('fetch',fetchSpy);
    runtime.beginPreview('customer');
    const result=await runtime.previewApi('/booking-map');
    expect(result.success).toBe(true);
    expect(result.map.tilePath).toBe('/api/booking-map/tiles/{z}/{x}/{y}.png');
    expect(result.map.attribution).toContain('نقشه واقعی نیست');
    expect((await runtime.previewApi('/booking-map',{method:'POST'})).success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    runtime.beginPreviewShutdown();
    expect((await runtime.previewApi('/booking-map')).success).toBe(false);
  });
  it('fails closed without explicit flag or with non-fixture API origin',async()=>{
    runtime.beginPreview('customer');
    vi.stubEnv('EXPO_PUBLIC_PAKSHO_MAP_FIXTURE','');
    expect((await runtime.previewApi('/booking-map')).success).toBe(false);
    vi.stubEnv('EXPO_PUBLIC_PAKSHO_MAP_FIXTURE','1');
    vi.stubEnv('EXPO_PUBLIC_API_URL','https://example.test/api');
    expect((await runtime.previewApi('/booking-map')).success).toBe(false);
  });
  it('only serves real pilot config for explicitly selected mode and local origin',async()=>{
    vi.stubEnv('EXPO_PUBLIC_PAKSHO_MAP_FIXTURE','tehran');
    runtime.beginPreview('customer');
    const result=await runtime.previewApi('/booking-map');
    expect(result.success).toBe(true);
    expect(result.map.tilePath).toBe('/api/booking-map/real-tiles/{z}/{x}/{y}.png');
    expect(result.map.attribution).toContain('OpenStreetMap');
    expect(result.map.attribution).toContain('BBBike');
    vi.stubEnv('EXPO_PUBLIC_API_URL','https://example.test/api');
    expect((await runtime.previewApi('/booking-map')).success).toBe(false);
  });
  it('cannot activate in release or outside preview',async()=>{
    await expect(runtime.previewApi('/booking-map')).rejects.toThrow();
    vi.stubGlobal('__DEV__',false);runtime.beginPreview('customer');
    expect(runtime.previewActive()).toBe(false);
    await expect(runtime.previewApi('/booking-map')).rejects.toThrow();
  });
});
