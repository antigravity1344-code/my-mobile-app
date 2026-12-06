import Constants from 'expo-constants';
import { previewActive, previewApi } from '../components/native/previewRuntime';
import { getApiAuthToken } from './authToken';
import { accountBlockedMessage, emitAccountBlocked, isAccountBlockedResponse } from './accountBlocked';
import { emitSessionExpired, isSessionExpiredResponse } from './sessionExpired';
import { FETCH_TIMEOUT_MS, withTimeoutSignal } from './fetchTimeout';

function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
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

export const API_BASE_URL = resolveApiBaseUrl();

/** پیام‌های عمومی و غیرفنی برای نمایش به کاربر. */
export const CONNECTION_ERROR_MESSAGE = 'ارتباط برقرار نشد. لطفاً اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.';
export const GENERIC_ERROR_MESSAGE = 'مشکلی پیش آمد. لطفاً دوباره تلاش کنید.';

export async function apiFetch(endpoint: string, options: RequestInit = {}) {
  if (previewActive()) return previewApi(endpoint, options);
  try {
    const token = getApiAuthToken();
    const { headers: optionHeaders, ...rest } = options;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    // فقط وقتی body رشته/JSON است Content-Type بگذار؛ برای FormData نباید ست شود.
    if (typeof rest.body === 'string') {
      headers['Content-Type'] = 'application/json';
    }

    if (optionHeaders) {
      new Headers(optionHeaders).forEach((value, key) => {
        headers[key] = value;
      });
    }

    const timeout = withTimeoutSignal(
      rest.signal ?? null,
      FETCH_TIMEOUT_MS,
      () => Date.now(),
      (fn, ms) => {
        const id = setTimeout(fn, ms);
        return { clear: () => clearTimeout(id) };
      },
    );
    const isOtpVerification = endpoint === '/auth/verify-otp';
    const reportOtpResponse = (stage: 'empty' | 'invalid_json' | 'invalid_success', status: number) => {
      if (isOtpVerification) console.warn('[Paksho OTP] response', stage, status);
    };
    let response: Response;
    let text: string;
    try {
      // headers را بعد از rest می‌گذاریم تا Authorization با options.headers پاک نشود.
      response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...rest,
        signal: timeout.signal,
        headers,
      });
      text = await response.text();
    } finally {
      timeout.clear();
    }
    if (!text) {
      reportOtpResponse('empty', response.status);
      return {
        success: false,
        message: GENERIC_ERROR_MESSAGE,
      };
    }

    try {
      const parsed = JSON.parse(text);
      if (response.ok && (!parsed || parsed.success !== true || !parsed.user || typeof parsed.token !== 'string')) {
        reportOtpResponse('invalid_success', response.status);
      }
      // کد وضعیت خطا (مثلاً ۴۰۱) را به پاسخ اضافه می‌کنیم تا صفحه‌ها بتوانند پایان نشست را تشخیص دهند.
      if (!response.ok && parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !('httpStatus' in parsed)) {
        parsed.httpStatus = response.status;
      }
      // حساب مسدود: اپ (مشتری/متخصص) پیام را نشان می‌دهد و کاربر را خارج می‌کند.
      if (isAccountBlockedResponse(parsed)) emitAccountBlocked(accountBlockedMessage(parsed));
      // نشست منقضی (۴۰۱ روی درخواستی که توکن داشت): اپ مشتری پیام می‌دهد و خارج می‌کند.
      if (isSessionExpiredResponse(parsed, { hadToken: Boolean(token), endpoint })) emitSessionExpired();
      return parsed;
    } catch {
      reportOtpResponse('invalid_json', response.status);
      return {
        success: false,
        message: GENERIC_ERROR_MESSAGE,
      };
    }
  } catch (error) {
    // console.error باعث RedBox/LogBox مزاحم روی گوشی می‌شود؛ warn کافی است.
    console.warn(`API Error on ${endpoint}:`, error);
    return { success: false, message: CONNECTION_ERROR_MESSAGE };
  }
}
