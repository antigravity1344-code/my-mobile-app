import { describe, expect, it } from 'vitest';
import { isApprovedIsolatedReceiptApi, isolatedLoopbackApi, isolatedStagingApi } from './isolatedConnectionTarget';

describe('isolated receipt API targets', () => {
  it('allows the historical loopback API and the approved HTTPS staging API', () => {
    expect(isApprovedIsolatedReceiptApi(isolatedLoopbackApi)).toBe(true);
    expect(isApprovedIsolatedReceiptApi(isolatedStagingApi)).toBe(true);
  });

  it('rejects production, HTTP staging, loopback variants and trailing-slash forms', () => {
    for (const api of [
      'https://pakshu.ir/api',
      'http://staging.pakshu.ir/api',
      'https://staging.pakshu.ir/api/',
      'https://staging.pakshu.ir:443/api',
      'http://127.0.0.1:4000/api/',
      'http://127.0.0.1:3000/api',
      'https://example.com/api',
    ]) {
      expect(isApprovedIsolatedReceiptApi(api)).toBe(false);
    }
  });
});
