export const isolatedLoopbackApi = 'http://127.0.0.1:4000/api';
export const isolatedStagingApi = 'https://staging.pakshu.ir/api';

export function isApprovedIsolatedReceiptApi(apiBaseUrl: string): boolean {
  return apiBaseUrl === isolatedLoopbackApi || apiBaseUrl === isolatedStagingApi;
}
