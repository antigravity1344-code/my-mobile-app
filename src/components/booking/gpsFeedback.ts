import type { LocationFailure } from '../../services/location';

/** GPS feedback and request lifetime for the native booking form. */
export const GPS_UNAVAILABLE_MESSAGE =
  'موقعیت دریافت نشد. مجوز مکان را بررسی کنید یا آدرس را دستی وارد کنید.';
export const GPS_RECEIVED_MESSAGE = 'موقعیت دریافت شد. نشانی را جداگانه بررسی کنید.';

const FAILURE_MESSAGES: Record<LocationFailure, string> = {
  permission_denied: 'مجوز دسترسی به موقعیت داده نشده است. اجازهٔ مکان را فعال کنید یا آدرس را دستی وارد کنید.',
  services_disabled: 'موقعیت گوشی خاموش است. آن را روشن کنید یا آدرس را دستی وارد کنید.',
  timeout: 'موقعیت در زمان انتظار پیدا نشد. دوباره تلاش کنید یا آدرس را دستی وارد کنید.',
  unavailable: GPS_UNAVAILABLE_MESSAGE,
};

export function messageForGpsResult(found: boolean, reason: LocationFailure = 'unavailable') {
  return found
    ? { tone: 'success' as const, message: GPS_RECEIVED_MESSAGE }
    : { tone: 'error' as const, message: FAILURE_MESSAGES[reason] };
}

export function createGpsRequestGate() {
  let current: symbol | null = null;
  return {
    begin() {
      if (current) return null;
      current = Symbol('gps-request');
      return current;
    },
    finish(request: symbol) {
      if (current !== request) return false;
      current = null;
      return true;
    },
    invalidate() {
      current = null;
    },
  };
}
