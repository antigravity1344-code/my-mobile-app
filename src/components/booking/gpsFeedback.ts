/** GPS feedback and request lifetime for the native booking form. */
export const GPS_UNAVAILABLE_MESSAGE =
  'موقعیت دریافت نشد. مجوز مکان را بررسی کنید یا آدرس را دستی وارد کنید.';
export const GPS_RECEIVED_MESSAGE = 'موقعیت دریافت شد. نشانی را جداگانه بررسی کنید.';

export function messageForGpsResult(found: boolean) {
  return found
    ? { tone: 'success' as const, message: GPS_RECEIVED_MESSAGE }
    : { tone: 'error' as const, message: GPS_UNAVAILABLE_MESSAGE };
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
