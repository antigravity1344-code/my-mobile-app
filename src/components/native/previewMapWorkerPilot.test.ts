import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Preview from './previewRuntime';
let runtime: typeof Preview;
const point = {latitude:35.68987654321,longitude:51.38876543219};
const address = 'نشانی آزمایشی نقشه';
const acceptPath = '/orders/PREVIEW-MAP-LOCATION-ORDER/accept';
const accept = (cleanerId: string) => runtime.previewApi(acceptPath,{method:'PUT',body:JSON.stringify({cleanerId})});
beforeEach(async () => {
  vi.resetModules(); vi.stubGlobal('__DEV__',true);
  vi.stubEnv('EXPO_PUBLIC_PAKSHO_UI_PREVIEW','1');
  vi.stubEnv('EXPO_PUBLIC_PAKSHO_MAP_FIXTURE','tehran');
  vi.stubEnv('EXPO_PUBLIC_API_URL','http://127.0.0.1:8091/api');
  runtime = await import('./previewRuntime');
  runtime.beginPreview('customer');
});
afterEach(() => {runtime.endPreview();vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('isolated worker map pilot', () => {
  it('hides the address and pin until real worker UI accept request, returns exact same point afterward', async () => {
    const network = vi.fn(); vi.stubGlobal('fetch',network);
    expect(runtime.beginMapWorkerPilot(point,address)).toBe(true);
    const open = await runtime.previewApi('/orders/available');
    expect(open.orders).toHaveLength(1);
    expect(open.orders[0].address).toBe('تهران');
    expect(open.orders[0].orderLocation).toBeUndefined();
    expect((await runtime.previewApi('/orders')).orders).toEqual([]);
    expect((await accept('other-worker')).success).toBe(false);
    expect((await accept(runtime.MAP_PILOT_WORKER_ID)).success).toBe(true);
    expect((await runtime.previewApi('/orders/available')).orders).toEqual([]);
    const assigned = (await runtime.previewApi('/orders')).orders[0];
    expect(assigned).toMatchObject({status:'ACCEPTED',address,orderLocation:point,cleanerId:runtime.MAP_PILOT_WORKER_ID});
    expect((await accept(runtime.MAP_PILOT_WORKER_ID)).success).toBe(false);
    expect((await runtime.previewApi('/orders',{method:'POST'})).success).toBe(false);
    expect(network).not.toHaveBeenCalled();
    runtime.endMapWorkerPilot();
    expect((await accept(runtime.MAP_PILOT_WORKER_ID)).success).toBe(false);
    expect((await runtime.previewApi('/orders')).orders[0].id).not.toBe(assigned.id);
  });
  it('rejects invalid coordinates, other origins and retired sessions', async () => {
    expect(runtime.beginMapWorkerPilot({latitude:0,longitude:0},address)).toBe(false);
    vi.stubEnv('EXPO_PUBLIC_API_URL','https://example.test/api');
    expect(runtime.beginMapWorkerPilot(point,address)).toBe(false);
    vi.stubEnv('EXPO_PUBLIC_API_URL','http://127.0.0.1:8091/api');
    expect(runtime.beginMapWorkerPilot(point,address)).toBe(true);
    runtime.beginPreviewShutdown();
    expect(runtime.beginMapWorkerPilot(point,address)).toBe(false);
    expect((await accept(runtime.MAP_PILOT_WORKER_ID)).success).toBe(false);
  });
});
