// Trial transport contract only; opt-in is required before any request.
type Sender = (route: string, init: RequestInit) => Promise<unknown>;
type Denied = {ok: false; code: string};
type Amount = {amount: number; currency: 'toman' | 'rial'};
export type TrialStart = Denied | ({ok: true; authority: string} & Amount);
export type TrialReceipt = Denied | ({ok: true; refId: string} & Amount);

const paths = {start: '/test-payments/start', verify: '/test-payments/verify'} as const;
function record(x: unknown): Record<string, unknown> | null {
  return x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null;
}
function amount(x: Record<string, unknown>): Amount | null {
  return typeof x.amount === 'number' && Number.isSafeInteger(x.amount) && x.amount > 0 &&
    (x.currency === 'toman' || x.currency === 'rial') ? {amount: x.amount, currency: x.currency} : null;
}
function denied(code: string): Denied { return {ok: false, code}; }
function isTrialId(value: unknown, prefix: string): value is string {
  return typeof value === 'string' && value.startsWith(prefix) && /^[A-Za-z0-9-]{12,100}$/.test(value);
}
export function customerTrialPayment({enabled, send}: {enabled: boolean; send: Sender}) {
  async function post(kind: keyof typeof paths, field: string, value: string) {
    if (!enabled) return denied('TRIAL_DISABLED');
    if (!value || value.length > 150) return denied('INVALID_INPUT');
    try {
      const result = record(await send(paths[kind], {method: 'POST', body: JSON.stringify({[field]: value})}));
      if (!result) return denied('UNEXPECTED_REPLY');
      if (result.success !== true) return denied(typeof result.code === 'string' ? result.code : 'REQUEST_FAILED');
      if (result.testOnly !== true) return denied('NOT_A_TRIAL_REPLY');
      const parsedAmount = amount(result);
      if (!parsedAmount) return denied('UNEXPECTED_REPLY');
      return {ok: true as const, result, value: parsedAmount};
    } catch { return denied('TRANSPORT_ERROR'); }
  }
  return {
    async start(orderId: string): Promise<TrialStart> {
      const reply = await post('start', 'orderId', orderId.trim());
      if (!reply.ok) return reply;
      return isTrialId(reply.result.authority, 'TEST-') && !reply.result.authority.startsWith('TEST-RECEIPT-')
        ? {ok: true, authority: reply.result.authority, ...reply.value} : denied('UNEXPECTED_REPLY');
    },
    async verify(authority: string): Promise<TrialReceipt> {
      if (!enabled) return denied('TRIAL_DISABLED');
      if (!isTrialId(authority, 'TEST-') || authority.startsWith('TEST-RECEIPT-')) return denied('INVALID_INPUT');
      const reply = await post('verify', 'authority', authority);
      if (!reply.ok) return reply;
      return isTrialId(reply.result.refId, 'TEST-RECEIPT-')
        ? {ok: true, refId: reply.result.refId, ...reply.value} : denied('UNEXPECTED_REPLY');
    },
  };
}

export function taftanTrialPaymentAllowed(input: {
  orderId: string; configuredOrderId?: string; flag?: string; packageId?: string;
  hasTrialKey: boolean; isPreview: boolean;
}): boolean {
  return !input.isPreview && input.packageId === 'com.paksho.customer.taftan' &&
    input.flag === '1' && input.hasTrialKey &&
    Boolean(input.configuredOrderId) && input.orderId === input.configuredOrderId;
}
