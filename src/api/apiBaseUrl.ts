import Constants from 'expo-constants';
import { isApprovedIsolatedReceiptApi } from '../components/native/isolatedConnectionTarget';

export function resolveApiBaseUrl(
  expoPublicApiUrl?: string,
  expoPublicPakshoIsolatedTest?: string,
): string {
  const raw = expoPublicApiUrl;
  if (expoPublicPakshoIsolatedTest === '1') {
    if (!raw || raw !== raw.trim() || !isApprovedIsolatedReceiptApi(raw)) {
      throw new Error('Isolated test requires an approved exact API URL in EXPO_PUBLIC_API_URL.');
    }
    return raw;
  }

  const fromEnv = raw?.replace(/\/$/, '');
  if (fromEnv) {
    return fromEnv.endsWith('/api') ? fromEnv : `${fromEnv}/api`;
  }

  const hostUri = Constants.expoConfig?.hostUri || Constants.expoGoConfig?.debuggerHost || '';
  const host = hostUri.split(':')[0];

  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:3000/api`;
  }

  return 'http://192.168.1.2:3000/api';
}

export function usesStrictIsolatedApiFetch(apiBaseUrl: string): boolean {
  return isApprovedIsolatedReceiptApi(apiBaseUrl);
}

export function mergeIsolatedFetchInit(apiBaseUrl: string, init: RequestInit = {}): RequestInit {
  if (!usesStrictIsolatedApiFetch(apiBaseUrl)) return init;
  const { redirect: _ignoredRedirect, ...rest } = init;
  return { ...rest, redirect: 'error' };
}