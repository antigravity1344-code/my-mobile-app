import { isApprovedIsolatedReceiptApi } from '../components/native/isolatedConnectionTarget';

export function resolveApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.EXPO_PUBLIC_API_URL;
  if (env.EXPO_PUBLIC_PAKSHO_ISOLATED_TEST === '1') {
    if (!raw || raw !== raw.trim() || !isApprovedIsolatedReceiptApi(raw)) {
      throw new Error('Isolated test requires an approved exact API URL in EXPO_PUBLIC_API_URL.');
    }
    return raw;
  }

  const fromEnv = raw?.replace(/\/$/, '');
  if (fromEnv) {
    return fromEnv.endsWith('/api') ? fromEnv : `${fromEnv}/api`;
  }

  // Lazy-load expo-constants so isolated-test unit checks avoid React Native.
  const Constants = require('expo-constants').default as {
    expoConfig?: { hostUri?: string };
    expoGoConfig?: { debuggerHost?: string };
  };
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
  return { ...init, redirect: init.redirect ?? 'error' };
}