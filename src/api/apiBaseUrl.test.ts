import { describe, expect, it } from 'vitest';
import { isolatedLoopbackApi, isolatedStagingApi } from '../components/native/isolatedConnectionTarget';
import { mergeIsolatedFetchInit, resolveApiBaseUrl, usesStrictIsolatedApiFetch } from './apiBaseUrl';

describe('isolated API base URL policy', () => {
  it('keeps the exact raw approved URL in isolated test mode', () => {
    expect(resolveApiBaseUrl({
      EXPO_PUBLIC_PAKSHO_ISOLATED_TEST: '1',
      EXPO_PUBLIC_API_URL: isolatedStagingApi,
    })).toBe(isolatedStagingApi);
    expect(resolveApiBaseUrl({
      EXPO_PUBLIC_PAKSHO_ISOLATED_TEST: '1',
      EXPO_PUBLIC_API_URL: isolatedLoopbackApi,
    })).toBe(isolatedLoopbackApi);
  });

  it('rejects normalized or non-approved isolated test URLs', () => {
    for (const api of [
      isolatedStagingApi + '/',
      'https://staging.pakshu.ir',
      'https://pakshu.ir/api',
      'http://staging.pakshu.ir/api',
    ]) {
      expect(() => resolveApiBaseUrl({
        EXPO_PUBLIC_PAKSHO_ISOLATED_TEST: '1',
        EXPO_PUBLIC_API_URL: api,
      })).toThrow(/approved exact API URL/);
    }
  });

  it('enables strict no-redirect fetch policy only for approved isolated receipt APIs', () => {
    expect(usesStrictIsolatedApiFetch(isolatedStagingApi)).toBe(true);
    expect(usesStrictIsolatedApiFetch(isolatedLoopbackApi)).toBe(true);
    expect(usesStrictIsolatedApiFetch('https://pakshu.ir/api')).toBe(false);
  });

  it('merges redirect error into fetch init for approved isolated receipt APIs', () => {
    expect(mergeIsolatedFetchInit(isolatedStagingApi, { signal: null as unknown as AbortSignal }).redirect).toBe('error');
    expect(mergeIsolatedFetchInit('https://pakshu.ir/api', { redirect: 'follow' }).redirect).toBe('follow');
  });
});