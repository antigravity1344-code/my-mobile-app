import { scheduledCompletionInput, completionInput, completionStatusText, readCompletion } from '../../features/orders/services/completionInput';
import { STAIR_SERVICE } from '../../../server/pricing/staircase';
import { displayCurrencyUnit, formatStoredAmount } from '../../features/orders/services/money';
import { describeServiceOptions } from '../native/workerServiceCategory';
import { previewActive } from '../native/previewRuntime';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Hammer,
  Paintbrush,
  Sparkles,
  MapPin,
  Clock,
  CheckCircle2,
  Phone,
  User,
  ShieldCheck,
  AlertCircle,
  Sofa,
} from 'lucide-react';
import { useOrders } from '../../features/orders';
import { CleanersScreen } from '../../features/cleaners';
import { apiFetch } from '../../api/apiClient';
import { attachStoredAuthToken } from '../../api/authToken';
import type { ApiOrder } from '../../api/types';
import { WORKER_TOKEN_KEY } from '../native/workerLoginStorage';
import { appStorage } from '../../utils/storage';
import { WorkerIncomeReportPanel } from './WorkerIncomeReportPanel';
import { WorkerWalletPanel } from './WorkerWalletPanel';

export type SpecialistRole = 'cleaner' | 'hourly_laborer' | 'painter' | 'sofa_cleaner';

interface OpenOrder {
  durationHours: number;
  currencyUnit?: string;
  completion: ApiOrder['completion'];
  extension: ApiOrder['extension'];
  publicTierBadge: ApiOrder['publicTierBadge'];
  completionAcceptanceKey: string | null;
  startStatus?: string | null;
  id: string;
  serviceId: string;
  serviceTitle: string;
  roleRequired: SpecialistRole;
  badge: string;
  customerName: string;
  phone: string;
  district: string;
  address: string;
  date: string;
  timeSlot: string;
  priceTotal: number;
  paymentMethod: 'ONLINE' | 'CASH';
  details: Record<string, string | number | boolean>;
  status: 'OPEN' | 'ACCEPTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCEL_REQUESTED';
}

function roleForService(serviceId: string): SpecialistRole {
  if (serviceId === 'hourly_labor') return 'hourly_laborer';
  if (serviceId === 'building_painting') return 'painter';
  if (serviceId === 'sofa_carpet_washing') return 'sofa_cleaner';
  return 'cleaner';
}

/** سفارش سرور به‌علاوهٔ چند فیلد اختیاری که ممکن است در آینده از سرور بیایند. */
type ServerOrderLike = ApiOrder & {
  pricingType?: string;
  badge?: string;
};

const WORKER_ACTIVE_API_STATUSES = ['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'IN_PROGRESS'];

function mapApiOrderToOpenOrder(order: ServerOrderLike): OpenOrder | null {
  const serviceId = order.serviceId || 'home_unit_cleaning';
  const addressText = typeof order.address === 'string' ? order.address : '';
  const district =
    (addressText ? addressText.split('،')[0] || addressText.split(' ')[0] : '') || '—';

  let status: OpenOrder['status'];
  if (order.status === 'PENDING') status = 'OPEN';
  else if (order.status === 'ACCEPTED' || order.status === 'ASSIGNED' || order.status === 'CONFIRMED') status = 'ACCEPTED';
  else if (order.status === 'IN_PROGRESS') status = 'IN_PROGRESS';
  else if (order.status === 'COMPLETED') status = 'COMPLETED';
  else if (order.status === 'CANCEL_REQUESTED') status = 'CANCEL_REQUESTED';
  else return null;

  const details: Record<string, string | number | boolean> = {};
  if (typeof order.durationHours === 'number' && order.durationHours > 0) {
    details['مدت'] = `${order.durationHours} ساعت`;
  }
  if (order.serviceOptions && typeof order.serviceOptions === 'object') {
    for (const [k, v] of Object.entries(order.serviceOptions)) {
      if (serviceId === STAIR_SERVICE && k === 'noLift') {
        const [elevator] = describeServiceOptions(serviceId, { noLift: v });
        if (elevator) details[elevator.label] = elevator.value;
      } else if (v !== undefined && v !== null) {
        details[k] = v as string | number | boolean;
      }
    }
  }
  if (order.addressNotes) details['یادداشت آدرس'] = String(order.addressNotes);

  return {
    id: order.id,
    durationHours: order.durationHours || 0,
    currencyUnit: order.currencyUnit,
    completion: readCompletion(order.completion),
    extension: order.extension,
    publicTierBadge: order.publicTierBadge,
    completionAcceptanceKey: order.completionAcceptanceKey || null,
    startStatus: order.startStatus,
    serviceId,
    serviceTitle: order.serviceTitle || 'سفارش',
    roleRequired: roleForService(serviceId),
    badge:
      order.pricingType === 'hourly'
        ? 'ساعتی'
        : order.pricingType === 'per_sqm'
          ? 'متراژی'
          : order.badge || 'سفارش',
    customerName: order.customerName || '—',
    phone: order.customerPhone || '—',
    district,
    address: addressText || '—',
    date: order.dateLabel || order.date || '—',
    timeSlot: order.time || '—',
    priceTotal: order.price || 0,
    paymentMethod: order.paymentMethod === 'ONLINE' ? 'ONLINE' : 'CASH',
    details,
    status,
  };
}

function readStoredUserId(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'object' && raw !== null && 'id' in raw) {
    return String((raw as { id?: unknown }).id || '');
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed?.id ? String(parsed.id) : '';
    } catch {
      return '';
    }
  }
  return '';
}

export const SpecialistPortalScreen: React.FC = () => {
  const { refreshOrders } = useOrders();
  const [activeRole, setActiveRole] = useState<SpecialistRole>('cleaner');
  const [portalView, setPortalView] = useState<'orders' | 'cleaners' | 'wallet'>('orders');
  const [availableOrdersRaw, setAvailableOrdersRaw] = useState<ApiOrder[]>([]);
  const [loadingAvailable, setLoadingAvailable] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [completionDrafts, setCompletionDrafts] = useState<Record<string, { hours: string; amount: string }>>({});
  const [completionMessage, setCompletionMessage] = useState('');
  const setCompletionDraft = (id: string, field: 'hours' | 'amount', value: string) => {
    setCompletionDrafts(prev => ({ ...prev, [id]: { ...(prev[id] || { hours: '', amount: '' }), [field]: value } }));
  };
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [myActiveOrders, setMyActiveOrders] = useState<OpenOrder[]>([]);
  const [workerUserId, setWorkerUserId] = useState<string>('');

  useEffect(() => {
    let alive = true;
    void (async () => {
      await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
      const workerRaw = await appStorage.getItem<unknown>('PAKSHO_USER_WORKER', null);
      const id = readStoredUserId(workerRaw);
      if (alive) setWorkerUserId(id);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const loadAvailable = useCallback(async () => {
    setLoadingAvailable(true);
    setLoadError(null);
    try {
      const availRes = await apiFetch('/orders/available');
      if (availRes.success && Array.isArray(availRes.orders)) {
        setAvailableOrdersRaw(availRes.orders as ApiOrder[]);
      if (workerUserId) {
        const mineRes = await apiFetch('/orders');
        if (mineRes.success && Array.isArray(mineRes.orders)) {
          const active = (mineRes.orders as ApiOrder[])
            .filter((o) => WORKER_ACTIVE_API_STATUSES.includes(String(o.status)) || o.status === 'CANCEL_REQUESTED')
            .map(mapApiOrderToOpenOrder)
            .filter((order): order is OpenOrder => order != null);
          setMyActiveOrders(active);
        } else {
          setMyActiveOrders([]);
        }
      } else {
        setMyActiveOrders([]);
      }
      } else {
        setAvailableOrdersRaw([]);
        setLoadError(availRes.message || availRes.error || 'سفارش بازی از سرور دریافت نشد.');
      }
    } catch {
      setAvailableOrdersRaw([]);
      setLoadError('خطا در ارتباط با سرور برای سفارش‌های باز.');
    } finally {
      setLoadingAvailable(false);
    }
  }, [workerUserId]);

  useEffect(() => {
    void loadAvailable();
  }, [loadAvailable]);

  const filteredOrders = useMemo(() => {
    return availableOrdersRaw
      .map(mapApiOrderToOpenOrder)
      .filter((order): order is OpenOrder => order != null && order.roleRequired === activeRole && order.status === 'OPEN');
  }, [availableOrdersRaw, activeRole]);

  const respondToExtension = async (order: OpenOrder, answer: "yes" | "no") => {
    const pending = order.extension?.pending;
    if (!workerUserId || completingId || previewActive() || !pending) return;
    setCompletingId(order.id);
    setLoadError(null);
    try {
      const res = await apiFetch("/orders/" + encodeURIComponent(order.id) + "/extension-response", {
        method: "PUT", body: JSON.stringify({ requestId: pending.id, answer }),
      });
      if (!res.success) setLoadError(res.message || "ثبت پاسخ تمدید انجام نشد.");
    } catch {
      setLoadError("نتیجهٔ درخواست مشخص نیست. سفارش را بازخوانی کنید.");
    } finally {
      setCompletingId(null);
      void loadAvailable();
    }
  };

  const handleCompleteOrder = async (order: OpenOrder) => {
    const orderId = order.id;
    if (previewActive()) { setLoadError('ثبت واقعی در پیش‌نمایش مجاز نیست.'); return; }
    if (completingId || (order.completion && order.completion.status !== 'rejected') || !order.completionAcceptanceKey || order.startStatus === 'disputed') return;
    const draft = completionDrafts[orderId];
    const values = order.serviceId === STAIR_SERVICE ? {} : order.extension ? scheduledCompletionInput(draft?.hours || '') : completionInput(order.durationHours > 0, draft?.hours || '', draft?.amount || '');
    if (!values) { setLoadError('ساعات واقعی را با حداکثر دو رقم اعشار و مبلغ نهایی را به‌صورت عدد صحیح وارد کنید.'); return; }
    if (!workerUserId) {
      setLoadError('شناسه متخصص واقعی پیدا نشد. با حساب متخصص وارد شوید.');
      return;
    }
    setCompletingId(orderId);
    setLoadError(null);
    try {
      const res = await apiFetch('/orders/' + encodeURIComponent(orderId) + '/complete', {
        method: 'PUT',
        body: JSON.stringify({ acceptanceKey: order.completionAcceptanceKey, ...values }),
      });
      const completion = readCompletion(res.order?.completion);
      if (res.success && completion) {
        setCompletionMessage(completionStatusText(completion.status));
        await loadAvailable();
        void refreshOrders();
      } else {
        setLoadError(res.message || res.error || 'تکمیل سفارش ناموفق بود.');
      }
    } catch {
      setLoadError('خطا در تکمیل سفارش.');
    } finally {
      setCompletingId(null);
      void loadAvailable();
    }
  };

  const handleAcceptOrder = async (orderId: string) => {
    if (!workerUserId) {
      setLoadError('شناسه متخصص واقعی پیدا نشد. با حساب متخصص وارد شوید.');
      return;
    }
    setAcceptingId(orderId);
    setLoadError(null);
    try {
      const res = await apiFetch('/orders/' + encodeURIComponent(orderId) + '/accept', {
        method: 'PUT',
        body: JSON.stringify({ cleanerId: workerUserId }),
      });
      if (res.success) {
        await loadAvailable();
        void refreshOrders();
      } else {
        setLoadError(res.message || res.error || 'پذیرش سفارش ناموفق بود.');
      }
    } catch {
      setLoadError('خطا در پذیرش سفارش.');
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="space-y-4 text-right pb-6 font-sans">
      {/* هدر پنل متخصصین */}
      <div className="bg-gradient-to-r from-slate-900 to-sky-950 text-white rounded-2xl p-4 shadow-md border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold">پورتال متخصصین و نیروهای کاری</h3>
          </div>
          <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
            وضعیت: آماده پذیرش کار
          </span>
        </div>
        <p className="text-xs text-slate-300">مشاهده مشخصات کامل درخواست‌ها و انتخاب سفارشات مرتبط با تخصص شما</p>
      </div>

      {/* سوییچ حالت: سفارش‌های در انتظار پذیرش / بازارگاه متخصصین */}
      <div className="bg-slate-100 p-1 rounded-xl border border-slate-200 flex gap-1">
        <button
          onClick={() => setPortalView('orders')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            portalView === 'orders' ? 'bg-sky-600 text-white shadow' : 'text-slate-600 hover:text-slate-800'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>سفارش‌های در انتظار پذیرش</span>
        </button>
        <button
          onClick={() => setPortalView('cleaners')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            portalView === 'cleaners' ? 'bg-sky-600 text-white shadow' : 'text-slate-600 hover:text-slate-800'
          }`}
        >
          <User className="w-3.5 h-3.5" />
          <span>فهرست و بازارگاه متخصصین</span>
        </button>
        <button
          onClick={() => setPortalView('wallet')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            portalView === 'wallet' ? 'bg-sky-600 text-white shadow' : 'text-slate-600 hover:text-slate-800'
          }`}
        >
          <span>کیف پول</span>
        </button>
      </div>

      {portalView === 'wallet' ? (
        <div className="space-y-4">
          <WorkerIncomeReportPanel />
          <WorkerWalletPanel />
        </div>
      ) : portalView === 'cleaners' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <CleanersScreen />
        </div>
      ) : (
        <>
          {/* انتخاب نقش/تخصص کاری */}
          <div className="bg-slate-100 p-1.5 rounded-xl border border-slate-200">
        <p className="text-[11px] font-bold text-slate-600 mb-1.5 px-1">تخصص شما چیست؟ (نقش کاری)</p>
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={() => setActiveRole('cleaner')}
            className={`py-2 px-1 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
              activeRole === 'cleaner' ? 'bg-sky-600 text-white shadow' : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>نظافتچی</span>
          </button>
          <button
            onClick={() => setActiveRole('sofa_cleaner')}
            className={`py-2 px-1 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
              activeRole === 'sofa_cleaner' ? 'bg-teal-600 text-white shadow' : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Sofa className="w-3.5 h-3.5" />
            <span>مبل‌شو</span>
          </button>
          <button
            onClick={() => setActiveRole('hourly_laborer')}
            className={`py-2 px-1 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
              activeRole === 'hourly_laborer' ? 'bg-amber-600 text-white shadow' : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>کارگر ساعتی</span>
          </button>
          <button
            onClick={() => setActiveRole('painter')}
            className={`py-2 px-1 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
              activeRole === 'painter' ? 'bg-indigo-600 text-white shadow' : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>نقاش</span>
          </button>
        </div>
      </div>

      {/* بنر راهنمای تخصص */}
      <div className="bg-sky-50 border border-sky-200/80 rounded-xl p-3 flex items-start gap-2 text-sky-900 text-xs">
        <AlertCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">
            {activeRole === 'cleaner' && 'سفارش‌های نظافت منزل، واحد و دفاتر اداری'}
            {activeRole === 'sofa_cleaner' && 'سفارش‌های مبل‌شویی، فرش‌شویی و شستشوی تشک در محل'}
            {activeRole === 'hourly_laborer' && 'سفارش‌های جابجایی اثاثیه، بارگیری، تخلیه و کارهای سنگین'}
            {activeRole === 'painter' && 'سفارش‌های نقاشی ساختمان، رنگ‌آمیزی و بتونه‌کاری متراژی'}
          </span>
          <p className="text-[11px] text-sky-700 mt-0.5">
            مشخصات کامل هر درخواست را بررسی کرده و در صورت تمایل دکمه «قبول سفارش» را بزنید.
          </p>
        </div>
      </div>

      {completionMessage ? <p role="status">{completionMessage}</p> : null}
      {loadError ? <p role="alert">{loadError}</p> : null}
      {/* لیست سفارشات قابل انتخاب */}
      <div className="space-y-3">
        {myActiveOrders.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-slate-800">کارهای فعال من ({myActiveOrders.length})</h4>
          {myActiveOrders.map((order) => (
            <div key={'mine-' + order.id} className="bg-white border border-emerald-200 rounded-xl p-3 space-y-2 text-right">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-700">کار فعال</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">{order.status === 'CANCEL_REQUESTED' ? 'درخواست لغو در حال بررسی' : order.status === 'IN_PROGRESS' ? 'در حال انجام' : 'پذیرفته‌شده'}</span>
              </div>
              <p className="text-xs text-slate-700">{order.serviceTitle}</p>
              <p className="text-[11px] text-slate-500">{order.district} — {order.customerName}</p>
              {order.publicTierBadge && <p>سطح مشتری: {order.publicTierBadge.label}</p>}
              {order.publicTierBadge?.summary && <p>{order.publicTierBadge.summary}</p>}
              {order.status === 'CANCEL_REQUESTED' ? (
                <p className="text-[11px] text-amber-800">درخواست لغو این سفارش در حال بررسی است. تا پایان بررسی کار را ادامه ندهید.</p>
              ) : order.completion && order.completion.status !== 'rejected' ? <p>{completionStatusText(order.completion.status)}</p> : order.completionAcceptanceKey && order.startStatus !== 'disputed' ? (
              <div>
                {order.extension?.pending && <div>
                  <p>مشتری یک ساعت اضافه درخواست کرده است. دستمزد: {formatStoredAmount(order.extension.pending.amount, order.currencyUnit)}</p>
                  <button type="button" disabled={completingId !== null} onClick={() => void respondToExtension(order, "yes")}>پذیرش تمدید</button>
                  <button type="button" disabled={completingId !== null} onClick={() => void respondToExtension(order, "no")}>رد تمدید</button>
                </div>}
                {order.completion ? <p>{completionStatusText(order.completion.status)}</p> : null}
                {order.serviceId === STAIR_SERVICE ? (
                  <p>مبلغ نهایی طبق سفارش: {formatStoredAmount(order.priceTotal, order.currencyUnit)}</p>
                ) : <>
                {order.durationHours > 0 ? <label className="flex flex-col items-center gap-1">ساعات واقعی کار<input aria-label="ساعات واقعی کار" className="min-h-11 w-[116px] max-w-full rounded-lg border border-slate-300 px-2 text-center" inputMode="decimal" disabled={completingId !== null} value={completionDrafts[order.id]?.hours || ''} onChange={e => setCompletionDraft(order.id, 'hours', e.target.value)} /></label> : null}
                {order.extension ? <p>مبلغ محاسبه‌شده: {formatStoredAmount(order.extension.total, order.currencyUnit)}</p> : (
                <label>مبلغ نهایی کل کار ({displayCurrencyUnit(order.currencyUnit ?? '') || 'تومان'})، پیش از کسر کمیسیون<input aria-label="مبلغ نهایی کل کار" inputMode="numeric" disabled={completingId !== null} value={completionDrafts[order.id]?.amount || ''} onChange={e => setCompletionDraft(order.id, 'amount', e.target.value)} /></label>
                )}
                </>}
              <button
                type="button"
                onClick={() => void handleCompleteOrder(order)}
                disabled={completingId !== null || !workerUserId}
                className="w-full bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold py-2 rounded-lg"
              >
                {completingId === order.id ? 'در حال ثبت...' : 'ثبت پایان کار و مبلغ'}
              </button>
              </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
{loadingAvailable ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-slate-500 space-y-1">
            <Briefcase className="w-8 h-8 text-slate-300 mx-auto animate-pulse" />
            <p className="text-xs font-bold">در حال بارگذاری سفارش‌ها...</p>
          </div>
        ) : loadError ? (
          <div className="bg-white border border-dashed border-rose-300 rounded-2xl p-6 text-center text-rose-600 space-y-2">
            <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
            <p className="text-xs font-bold">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadAvailable()}
              className="text-[11px] font-bold text-sky-700 underline cursor-pointer"
            >
              تلاش مجدد
            </button>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-slate-500 space-y-1">
            <Briefcase className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold">سفارش بازی برای این تخصص نیست.</p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const isAccepted = order.status === 'ACCEPTED' || order.status === 'IN_PROGRESS' || order.status === 'COMPLETED';

            return (
              <div
                key={order.id}
                className={`bg-white border rounded-2xl p-4 space-y-3 transition shadow-sm ${
                  isAccepted ? 'border-emerald-500 bg-emerald-50/20' : 'border-slate-200'
                }`}
              >
                {/* هدر سفارش */}
                <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="bg-sky-100 text-sky-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                      {order.badge}
                    </span>
                    {order.publicTierBadge && <span className="text-[10px]">سطح مشتری: {order.publicTierBadge.label}</span>}
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                      isAccepted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-100 text-amber-800 border border-amber-300'
                    }`}
                  >
                    {isAccepted ? 'قبول شده توسط شما' : 'آماده پذیرش'}
                  </span>
                </div>

                {/* عنوان و قیمت */}
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{order.serviceTitle}</h4>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{order.date} • {order.timeSlot}</span>
                    </p>
                  </div>
                  <div className="text-left">
                    <span className="text-xs font-black text-emerald-600 block">
                      {order.priceTotal.toLocaleString('fa-IR')} تومان
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {order.paymentMethod === 'ONLINE' ? 'پرداخت شده آنلاین' : 'پرداخت نقدی در محل'}
                    </span>
                  </div>
                </div>

                {/* جزئیات مشخصات سفارش */}
                <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-2.5 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span><strong className="text-slate-900">مشتری:</strong> {order.customerName}</span>
                    {order.phone && order.phone !== '—' ? (
                      <span className="text-slate-400 font-mono text-[11px] mr-auto flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {order.phone}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-start gap-1.5 text-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-900">محل انجام کار:</strong> {order.address}
                    </span>
                  </div>

                  {/* ویژگی‌ها و درخواست‌های خاص سفارش */}
                  <div className="border-t border-slate-200/60 pt-1.5 grid grid-cols-2 gap-1 text-[11px] text-slate-600">
                    {Object.entries(order.details).map(([key, val]) => (
                      <div key={key} className="flex items-center gap-1">
                        <span className="text-slate-400">• {key}{key.endsWith('؟') ? '' : ':'}</span>
                        <span className="font-bold text-slate-800">{String(val)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* دکمه اقدام سفارش */}
                <div className="pt-1 flex gap-2">
                  {!isAccepted ? (
                    <button
                      type="button"
                      onClick={() => void handleAcceptOrder(order.id)}
                      disabled={acceptingId === order.id || !workerUserId}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-xs py-2.5 rounded-xl shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{acceptingId === order.id ? 'در حال پذیرش...' : 'قبول این سفارش'}</span>
                    </button>
                  ) : (
                    <div className="w-full flex items-center justify-between bg-emerald-100 border border-emerald-300 rounded-xl p-2 text-xs text-emerald-900">
                      <span className="font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        سفارش در لیست ماموریت‌های شما ثبت شد
                      </span>
                      <button className="bg-emerald-600 text-white font-bold text-[11px] px-3 py-1 rounded-lg">
                        تکمیل شد
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
        </>
      )}
    </div>
  );
};
