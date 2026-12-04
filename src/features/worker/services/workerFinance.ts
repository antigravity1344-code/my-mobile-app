import { apiFetch } from '../../../api/apiClient';
import { previewActive } from '../../../components/native/previewRuntime';
import { attachStoredAuthToken } from '../../../api/authToken';
import { appStorage } from '../../../utils/storage';
import { WORKER_TOKEN_KEY } from '../../../components/native/workerLoginStorage';

export type WorkerWalletBalance = { currencyUnit: string; balance: number };
export type WorkerWalletTransaction = {
  id: string;
  type: 'COMMISSION' | 'TOPUP';
  amount: number;
  currencyUnit: string;
  orderId: string | null;
  createdAt: string;
  grossAmount: number | null;
  commissionBaseAmount: number | null;
  commissionAmount: number | null;
  netAmount: number | null;
  ratePercent: number | null;
};
export type WorkerWallet = {
  balances: WorkerWalletBalance[];
  canAcceptNewOrders: boolean;
  topUpAvailable: boolean;
  transactions: WorkerWalletTransaction[];
};
export type WorkerCommissionPolicy = {
  version: number;
  ratePercent: number;
  effectiveAt: string | null;
};
export type WorkerWeeklyIncomeTotal = {
  currencyUnit: string;
  jobCount: number;
  grossAmount: number;
  commissionAmount: number;
  netAmount: number;
};
export type WorkerWeeklyIncomeReport = {
  calendar: 'jalali';
  weekStart: { year: number; month: number; day: number };
  weekEnd: { year: number; month: number; day: number };
  totals: WorkerWeeklyIncomeTotal[];
};
export type WorkerIncomeTotal = {
  currencyUnit: string;
  jobCount: number;
  grossAmount: number;
  commissionAmount: number;
  netAmount: number;
};
export type WorkerIncomeMonth = {
  calendar: 'jalali';
  year: number;
  month: number;
  totals: WorkerIncomeTotal[];
};
export type WorkerIncomeReport = { months: WorkerIncomeMonth[] };
export type FinanceResult<T> = { success: true; value: T } | { success: false; message: string };
export type FinanceRequester = (path: string, options?: RequestInit) => Promise<unknown>;
export type WorkerAuthPreparer = () => Promise<void>;
const prepareWorkerAuth: WorkerAuthPreparer = () => attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isAmount = (value: unknown): value is number => isFiniteNumber(value) && Number.isSafeInteger(value);
const nullableAmount = (value: unknown): value is number | null => value === null || isAmount(value);
const nullableRate = (value: unknown): value is number | null => value === null || (isFiniteNumber(value) && value >= 0 && value <= 100);

export function parseWorkerWalletResponse(input: unknown): FinanceResult<WorkerWallet> {
  if (!isRecord(input) || input.success !== true || !isRecord(input.wallet)) {
    return { success: false, message: isRecord(input) && typeof input.message === 'string' ? input.message : 'اطلاعات کیف پول معتبر نیست.' };
  }
  const wallet = input.wallet;
  if (!Array.isArray(wallet.balances) || !Array.isArray(wallet.transactions) || typeof wallet.canAcceptNewOrders !== 'boolean' || typeof wallet.topUpAvailable !== 'boolean') {
    return { success: false, message: 'ساختار اطلاعات کیف پول معتبر نیست.' };
  }
  const balances: WorkerWalletBalance[] = [];
  for (const row of wallet.balances) {
    if (!isRecord(row) || typeof row.currencyUnit !== 'string' || !row.currencyUnit.trim() || !isAmount(row.balance)) {
      return { success: false, message: 'مانده کیف پول معتبر نیست.' };
    }
    balances.push({ currencyUnit: row.currencyUnit, balance: row.balance });
  }
  const transactions: WorkerWalletTransaction[] = [];
  for (const row of wallet.transactions) {
    if (!isRecord(row)) {
      return { success: false, message: 'گردش کیف پول معتبر نیست.' };
    }
    const commissionBaseAmount = row.commissionBaseAmount ?? null;
    if (typeof row.id !== 'string' || !row.id || (row.type !== 'COMMISSION' && row.type !== 'TOPUP') || !isAmount(row.amount) ||
      typeof row.currencyUnit !== 'string' || !row.currencyUnit.trim() || !(row.orderId === null || typeof row.orderId === 'string') || typeof row.createdAt !== 'string' || !row.createdAt ||
      !nullableAmount(row.grossAmount) || !nullableAmount(commissionBaseAmount) || !nullableAmount(row.commissionAmount) || !nullableAmount(row.netAmount) || !nullableRate(row.ratePercent)) {
      return { success: false, message: 'گردش کیف پول معتبر نیست.' };
    }
    transactions.push({
      id: row.id, type: row.type, amount: row.amount, currencyUnit: row.currencyUnit,
      orderId: row.orderId, createdAt: row.createdAt, grossAmount: row.grossAmount,
      commissionBaseAmount,
      commissionAmount: row.commissionAmount, netAmount: row.netAmount, ratePercent: row.ratePercent,
    });
  }
  return { success: true, value: { balances, canAcceptNewOrders: wallet.canAcceptNewOrders, topUpAvailable: wallet.topUpAvailable, transactions } };
}

export async function startWorkerWalletTopup(amount: number, currencyUnit: string, request: FinanceRequester = apiFetch, isPreview: () => boolean = previewActive, prepareAuth: WorkerAuthPreparer = prepareWorkerAuth): Promise<FinanceResult<{ id: string }>> {
  if (isPreview()) return { success: false, message: 'شارژ واقعی در پیش‌نمایش انجام نمی‌شود.' };
  try {
    await prepareAuth();
    if (isPreview()) return { success: false, message: 'شارژ واقعی در پیش‌نمایش انجام نمی‌شود.' };
    const response = await request('/workers/me/wallet/topup', { method: 'POST', body: JSON.stringify({ amount, currencyUnit }) });
    if (isPreview()) return { success: false, message: 'شارژ واقعی در پیش‌نمایش انجام نمی‌شود.' };
    if (!isRecord(response) || response.success !== true || !isRecord(response.intent) || typeof response.intent.id !== 'string' || !response.intent.id) {
      return { success: false, message: isRecord(response) && typeof response.message === 'string' ? response.message : 'شروع شارژ انجام نشد.' };
    }
    return { success: true, value: { id: response.intent.id } };
  } catch {
    return { success: false, message: 'ارتباط با سرور برقرار نشد. شارژ انجام نشد.' };
  }
}

export function parseWorkerCommissionPolicyResponse(input: unknown): FinanceResult<WorkerCommissionPolicy> {
  const policy = isRecord(input) && isRecord(input.policy) ? input.policy : null;
  if (!isRecord(input) || input.success !== true || !policy || !isAmount(policy.version) || policy.version < 0 || !isFiniteNumber(policy.ratePercent) || policy.ratePercent < 0 || policy.ratePercent > 100 ||
    !(policy.effectiveAt === null || typeof policy.effectiveAt === 'string')) {
    return { success: false, message: isRecord(input) && typeof input.message === 'string' ? input.message : 'درصد جاری کمیسیون دریافت نشد.' };
  }
  return { success: true, value: { version: policy.version, ratePercent: policy.ratePercent, effectiveAt: policy.effectiveAt } };
}

export async function loadWorkerWallet(request: FinanceRequester = apiFetch, isPreview: () => boolean = previewActive, prepareAuth: WorkerAuthPreparer = prepareWorkerAuth): Promise<FinanceResult<WorkerWallet>> {
  if (isPreview()) return { success: false, message: 'کیف پول واقعی در پیش‌نمایش در دسترس نیست.' };
  try {
    await prepareAuth();
    if (isPreview()) return { success: false, message: 'کیف پول واقعی در پیش‌نمایش در دسترس نیست.' };
    const response = await request('/workers/me/wallet');
    if (isPreview()) return { success: false, message: 'کیف پول واقعی در پیش‌نمایش در دسترس نیست.' };
    return parseWorkerWalletResponse(response);
  } catch {
    return { success: false, message: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.' };
  }
}

function isJalaliDay(value: unknown): value is { year: number; month: number; day: number } {
  return isRecord(value) && isAmount(value.year) && value.year >= 1
    && isAmount(value.month) && value.month >= 1 && value.month <= 12
    && isAmount(value.day) && value.day >= 1 && value.day <= 31;
}

export function parseWorkerWeeklyIncomeResponse(input: unknown): FinanceResult<WorkerWeeklyIncomeReport> {
  if (!isRecord(input) || input.success !== true || !isRecord(input.report)) {
    return { success: false, message: isRecord(input) && typeof input.message === 'string' ? input.message : 'گزارش درآمد هفته معتبر نیست.' };
  }
  const report = input.report;
  if (report.calendar !== 'jalali' || !isJalaliDay(report.weekStart) || !isJalaliDay(report.weekEnd) || !Array.isArray(report.totals)) {
    return { success: false, message: 'ساختار گزارش درآمد هفته معتبر نیست.' };
  }
  const totals: WorkerWeeklyIncomeTotal[] = [];
  for (const total of report.totals) {
    if (!isRecord(total) || typeof total.currencyUnit !== 'string' || !total.currencyUnit.trim()
      || !isAmount(total.jobCount) || total.jobCount < 1
      || !isAmount(total.grossAmount) || total.grossAmount < 0
      || !isAmount(total.commissionAmount) || total.commissionAmount < 0
      || !isAmount(total.netAmount) || total.netAmount < 0) {
      return { success: false, message: 'مبالغ گزارش درآمد هفته معتبر نیست.' };
    }
    totals.push({
      currencyUnit: total.currencyUnit,
      jobCount: total.jobCount,
      grossAmount: total.grossAmount,
      commissionAmount: total.commissionAmount,
      netAmount: total.netAmount,
    });
  }
  return {
    success: true,
    value: {
      calendar: 'jalali',
      weekStart: report.weekStart,
      weekEnd: report.weekEnd,
      totals,
    },
  };
}

export async function loadWorkerWeeklyIncome(request: FinanceRequester = apiFetch, isPreview: () => boolean = previewActive, prepareAuth: WorkerAuthPreparer = prepareWorkerAuth): Promise<FinanceResult<WorkerWeeklyIncomeReport>> {
  if (isPreview()) return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
  try {
    await prepareAuth();
    if (isPreview()) return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
    const response = await request('/workers/me/weekly-income');
    if (isPreview()) return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
    return parseWorkerWeeklyIncomeResponse(response);
  } catch {
    return { success: false, message: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.' };
  }
}

export function parseWorkerIncomeReportResponse(input: unknown): FinanceResult<WorkerIncomeReport> {
  if (!isRecord(input) || input.success !== true || !isRecord(input.report) || !Array.isArray(input.report.months)) {
    return { success: false, message: isRecord(input) && typeof input.message === 'string' ? input.message : 'گزارش درآمد معتبر نیست.' };
  }
  const months: WorkerIncomeMonth[] = [];
  for (const row of input.report.months) {
    if (!isRecord(row) || row.calendar !== 'jalali' || !isAmount(row.year) || row.year < 1 || !isAmount(row.month) || row.month < 1 || row.month > 12 || !Array.isArray(row.totals) || row.totals.length < 1) {
      return { success: false, message: 'ساختار گزارش ماهانه معتبر نیست.' };
    }
    const totals: WorkerIncomeTotal[] = [];
    for (const total of row.totals) {
      if (!isRecord(total) || typeof total.currencyUnit !== 'string' || !total.currencyUnit.trim() || !isAmount(total.jobCount) || total.jobCount < 1
        || !isAmount(total.grossAmount) || total.grossAmount < 0 || !isAmount(total.commissionAmount) || total.commissionAmount < 0
        || !isAmount(total.netAmount) || total.netAmount < 0) {
        return { success: false, message: 'مبالغ گزارش ماهانه معتبر نیست.' };
      }
      totals.push({
        currencyUnit: total.currencyUnit,
        jobCount: total.jobCount,
        grossAmount: total.grossAmount,
        commissionAmount: total.commissionAmount,
        netAmount: total.netAmount,
      });
    }
    months.push({ calendar: 'jalali', year: row.year, month: row.month, totals });
  }
  return { success: true, value: { months } };
}

export async function loadWorkerIncomeReport(request: FinanceRequester = apiFetch, isPreview: () => boolean = previewActive, prepareAuth: WorkerAuthPreparer = prepareWorkerAuth): Promise<FinanceResult<WorkerIncomeReport>> {
  if (isPreview()) return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
  try {
    await prepareAuth();
    if (isPreview()) return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
    const response = await request('/workers/me/income-report');
    if (isPreview()) return { success: false, message: 'گزارش درآمد واقعی در پیش‌نمایش در دسترس نیست.' };
    return parseWorkerIncomeReportResponse(response);
  } catch {
    return { success: false, message: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.' };
  }
}

export async function loadWorkerCommissionPolicy(request: FinanceRequester = apiFetch, isPreview: () => boolean = previewActive, prepareAuth: WorkerAuthPreparer = prepareWorkerAuth): Promise<FinanceResult<WorkerCommissionPolicy>> {
  if (isPreview()) return { success: false, message: 'درصد کمیسیون در پیش‌نمایش قابل دریافت نیست.' };
  try {
    await prepareAuth();
    if (isPreview()) return { success: false, message: 'درصد کمیسیون در پیش‌نمایش قابل دریافت نیست.' };
    const response = await request('/workers/me/commission-policy');
    if (isPreview()) return { success: false, message: 'درصد کمیسیون در پیش‌نمایش قابل دریافت نیست.' };
    return parseWorkerCommissionPolicyResponse(response);
  } catch {
    return { success: false, message: 'ارتباط با سرور برقرار نشد. درصد کمیسیون را بعداً دوباره بارگیری کنید.' };
  }
}
