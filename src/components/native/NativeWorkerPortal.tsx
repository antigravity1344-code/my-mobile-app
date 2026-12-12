import { extensionDeadlineText, scheduledCompletionInput, completionInput, completionStatusText, readCompletion } from '../../features/orders/services/completionInput';
import { STAIR_SERVICE } from '../../../server/pricing/staircase';
import { previewActive } from './previewRuntime';
import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  ScrollView,
  Pressable,
  StyleSheet,
  Linking,
  ActivityIndicator,
  BackHandler,
  Alert,
  TextInput,
  Keyboard
} from 'react-native';
import {
  Briefcase,
  MapPin,
  Clock,
  CheckCircle,
  Phone,
  User,
} from 'lucide-react-native';
import { UserData } from '../../types/user';
import { colors, shadowMd, shadowSm, type } from '../../theme/customerHome';
import { appStorage } from '../../utils/storage';
import { toPersianDigits } from '../../utils/jalaliDateOptions';
import { apiFetch } from '../../api/apiClient';
import { attachStoredAuthToken } from '../../api/authToken';
import { isAccountBlockedResponse } from '../../api/accountBlocked';
import { displayCurrencyUnit, formatStoredAmount } from '../../features/orders/services/money';
import { WORKER_TOKEN_KEY } from './workerLoginStorage';
import {
  canAcceptWorkerOrder,
  canCallWorkerCustomer,
  canCompleteWorkerOrder,
  canReportWorkerStart,
  isActiveWorkerJob,
  partitionWorkerJobs,
  workerStatusLabel,
  workerStatusTone,
  type WorkerStatusTone,
} from './workerOrderStatus';
import { useWorkerOrders, type WorkerOrdersHandle } from './useWorkerOrders';
import { mapWorkerOrder, type NativeOrder } from './workerOrderMapper';
import { OrderLocationButton } from '../booking/BookingMapPicker';
import { workerPriceLine } from './workerHomeModel';
import { WorkerIncomeReportNativePanel } from './WorkerIncomeReportNativePanel';
import { WorkerWalletNativePanel } from './WorkerWalletNativePanel';
import { WorkerAvailableOrderCard, WorkerAvailableOrderDetails } from './WorkerAvailableOrder';
import { installWorkerContentBackNavigation, type WorkerContentBackRef } from './workerBackNavigation';
import { AppText as Text } from '../../theme/AppText';

export type SpecialistCategory = 'all' | 'cleaner' | 'hourly_laborer' | 'painter' | 'sofa_cleaner';

interface NativeWorkerPortalProps {
  user: UserData;
  onSwitchToCustomer?: () => void;
  onLogout?: () => void;
  /** وقتی سرور نشست را نامعتبر می‌داند (۴۰۱)، دکمه «ورود دوباره» این را صدا می‌زند. */
  onSessionExpired?: () => void;
  /** تب اول هنگام باز شدن (از خانه یا نوار پایین). */
  initialTab?: 'available' | 'my_jobs';
  initialOrderId?: string | null;
  /** منبع مشترک سفارش‌ها از پوستهٔ اپ متخصص (خانه، نشان نوار پایین و این پنل). */
  orders: WorkerOrdersHandle<NativeOrder>;
  contentBackRef?: WorkerContentBackRef;
}

export const NativeWorkerPortal: React.FC<NativeWorkerPortalProps> = ({
  user,
  onSwitchToCustomer,
  onLogout,
  onSessionExpired,
  initialTab,
  initialOrderId = null,
  orders,
  contentBackRef,
}) => {
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId);
  useEffect(() => installWorkerContentBackNavigation(BackHandler, () => {
    if (selectedOrderId === null) return false;
    setSelectedOrderId(null);
    return true;
  }, contentBackRef), [selectedOrderId, contentBackRef]);
  const [activeCategory, setActiveCategory] = useState<SpecialistCategory>('all');
  const [activeTab, setActiveTab] = useState<'available' | 'my_jobs' | 'wallet'>(initialTab ?? 'available');
  const [completionDrafts, setCompletionDrafts] = useState<Record<string, { hours: string; amount: string }>>({});
  const setCompletionDraft = (id: string, field: 'hours' | 'amount', value: string) => {
    setCompletionDrafts(prev => ({ ...prev, [id]: { ...(prev[id] || { hours: '', amount: '' }), [field]: value } }));
  };
  const [successAlert, setSuccessAlert] = useState<string | null>(null);
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jobList = useRef<ScrollView>(null);
  const revealCompletionInput = (inputTag: number) => {
    jobList.current?.scrollResponderScrollNativeHandleToKeyboard(inputTag, 24, true);
  };
  useEffect(() => {
    const keyboard = Keyboard.addListener('keyboardDidShow', () => {
      const focused = TextInput.State.currentlyFocusedInput();
      if (focused) jobList.current?.scrollResponderScrollNativeHandleToKeyboard(focused, 24, true);
    });
    return () => {
      keyboard.remove();
      if (successTimer.current) clearTimeout(successTimer.current);
    };
  }, []);
  const showSuccess = (message: string, duration = 5000) => {
    if (successTimer.current) clearTimeout(successTimer.current);
    setSuccessAlert(message);
    successTimer.current = setTimeout(() => setSuccessAlert(null), duration);
  };
  // جلوگیری از ارسال دوباره پذیرش/تکمیل برای همان سفارش تا پاسخ قبلی برسد
  const actionsInFlight = useRef<Set<string>>(new Set());
  const [busyOrderIds, setBusyOrderIds] = useState<string[]>([]);

  const beginOrderAction = (orderId: string): boolean => {
    if (actionsInFlight.current.has(orderId)) return false;
    actionsInFlight.current.add(orderId);
    setBusyOrderIds(Array.from(actionsInFlight.current));
    return true;
  };

  const endOrderAction = (orderId: string) => {
    actionsInFlight.current.delete(orderId);
    setBusyOrderIds(Array.from(actionsInFlight.current));
  };

  const { ordersState, loading, fetchOrders } = orders;
  const availableOrders = ordersState.available;
  const myAcceptedOrders = ordersState.mine;

  const showActionError = (message: string) => {
    Alert.alert('خطا', message, [{ text: 'باشه' }]);
  };

  const handleAcceptOrder = async (order: NativeOrder) => {
    if (!user?.id || !canAcceptWorkerOrder(order.status)) return;
    if (!beginOrderAction(order.id)) return;
    try {
      const res = await apiFetch('/orders/' + order.id + '/accept', {
        method: 'PUT',
        body: JSON.stringify({ cleanerId: user.id }),
      });
      if (res.success) {
        setSelectedOrderId((current) => current === order.id ? null : current);
        showSuccess('سفارش «' + order.serviceTitle + '» با موفقیت پذیرفته شد.');
      } else {
        // حساب مسدود: دیالوگ و خروج را useAccountBlockedLogout نشان می‌دهد؛ دیالوگ دوم لازم نیست.
        if (!isAccountBlockedResponse(res)) showActionError(res.message || 'پذیرش سفارش انجام نشد.');
      }
    } catch {
      showActionError('اتصال اینترنت را بررسی و دوباره تلاش کنید.');
    } finally {
      endOrderAction(order.id);
      // بعد از موفقیت یا خطا (مثلاً سفارشی که مشتری لغو کرده) فهرست‌ها تازه می‌شوند تا کارت کهنه نماند.
      void fetchOrders('after-action');
    }
  };

  const handleDeclineDirectRequest = async (order: NativeOrder) => {
    if (!order.directRequest || !canAcceptWorkerOrder(order.status)) return;
    if (!beginOrderAction(order.id)) return;
    try {
      const res = await apiFetch('/orders/' + order.id + '/direct-request/decline', { method: 'PUT', body: '{}' });
      if (res.success) {
        setSelectedOrderId((current) => current === order.id ? null : current);
        showSuccess('درخواست طلایی رد شد و برای متخصص دیگری باز نمی‌شود.');
      } else if (!isAccountBlockedResponse(res)) {
        showActionError(res.message || 'رد درخواست انجام نشد.');
      }
    } catch {
      showActionError('اتصال اینترنت را بررسی و دوباره تلاش کنید.');
    } finally {
      endOrderAction(order.id);
      void fetchOrders('after-action');
    }
  };

  const reportWorkerStart = async (order: NativeOrder) => {
    if (!user?.id || !canReportWorkerStart(order.status, order.startReported, order.startAcceptanceKey)) return;
    if (!beginOrderAction(order.id)) return;
    try {
      await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
      const res = await apiFetch('/orders/' + encodeURIComponent(order.id) + '/start', {
        method: 'PUT',
        body: JSON.stringify({ acceptanceKey: order.startAcceptanceKey }),
      });
      if (res.success) {
        showSuccess('شروع کار ثبت شد. مشتری می‌تواند شروع کار را تأیید یا رد کند.', 9000);
      } else if (!isAccountBlockedResponse(res)) {
        showActionError(res.message || 'شروع کار ثبت نشد.');
      }
    } catch {
      showActionError('اتصال اینترنت را بررسی و دوباره تلاش کنید.');
    } finally {
      endOrderAction(order.id);
      void fetchOrders('after-action');
    }
  };

  const confirmReportStart = (order: NativeOrder) => {
    if (!canReportWorkerStart(order.status, order.startReported, order.startAcceptanceKey) || busyOrderIds.includes(order.id)) return;
    Alert.alert(
      'ثبت شروع کار',
      'آیا کار این سفارش را شروع کرده‌اید؟ این اعلام برای تأیید مشتری فرستاده می‌شود.',
      [
        { text: 'انصراف', style: 'cancel' },
        { text: 'بله، شروع کردم', onPress: () => void reportWorkerStart(order) },
      ],
    );
  };

  const respondToExtension = async (order: NativeOrder, answer: "yes" | "no") => {
    const pending = order.extension?.pending;
    if (!pending || previewActive() || !beginOrderAction(order.id)) return;
    try {
      await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
      const res = await apiFetch("/orders/" + encodeURIComponent(order.id) + "/extension-response", {
        method: "PUT", body: JSON.stringify({ requestId: pending.id, answer }),
      });
      if (!res.success) showActionError(res.message || "ثبت پاسخ تمدید انجام نشد.");
    } catch {
      showActionError("نتیجهٔ درخواست مشخص نیست. سفارش را بازخوانی کنید.");
    } finally {
      endOrderAction(order.id);
      void fetchOrders("after-action");
    }
  };

  const confirmCompleteOrder = (order: NativeOrder) => {
    if (!user?.id || !canCompleteWorkerOrder(order.status, order.startStatus) || (order.completion && order.completion.status !== 'rejected') || !order.completionAcceptanceKey) return;
    if (busyOrderIds.includes(order.id)) return;
    const draft = completionDrafts[order.id];
    const fixedStaircase = order.serviceId === STAIR_SERVICE;
    if (order.extension && !scheduledCompletionInput(draft?.hours || '')) {
      showActionError('ساعات واقعی کار را به شکل ۴ یا ۴٫۵ وارد کنید (حداکثر دو رقم اعشار).'); return;
    }
    if (!fixedStaircase && !order.extension && !completionInput((order.durationHours || 0) > 0, draft?.hours || '', draft?.amount || '')) {
      showActionError('ساعات واقعی را با حداکثر دو رقم اعشار و مبلغ نهایی را به‌صورت عدد صحیح وارد کنید.'); return;
    }
    Alert.alert(
      'اتمام کار',
      fixedStaircase
        ? 'آیا کار «' + order.serviceTitle + '» با مبلغ ثبت‌شدهٔ سفارش تمام شده است؟'
        : order.extension ? 'آیا کار تمام شده و ساعات واقعی درست است؟ مبلغ از رزرو و تمدیدهای تأییدشده محاسبه می‌شود.'
        : 'آیا کار «' + order.serviceTitle + '» تمام شده و ساعات و مبلغ واردشده درست است؟ نتیجه طبق روش تأیید شرکت ثبت می‌شود.',
      [
        { text: 'انصراف', style: 'cancel' },
        { text: 'بله، تمام شد', onPress: () => void handleCompleteOrder(order) },
      ],
      { cancelable: true },
    );
  };

  const handleCompleteOrder = async (order: NativeOrder) => {
    if (!user?.id || !canCompleteWorkerOrder(order.status, order.startStatus) || (order.completion && order.completion.status !== 'rejected') || !order.completionAcceptanceKey) return;
    if (previewActive()) { showActionError('ثبت واقعی در پیش‌نمایش مجاز نیست.'); return; }
    const draft = completionDrafts[order.id];
    const values = order.serviceId === STAIR_SERVICE ? {} : order.extension ? scheduledCompletionInput(draft?.hours || '') : completionInput((order.durationHours || 0) > 0, draft?.hours || '', draft?.amount || '');
    if (!values || !beginOrderAction(order.id)) return;
    try {
      await attachStoredAuthToken(appStorage, WORKER_TOKEN_KEY);
      const res = await apiFetch('/orders/' + encodeURIComponent(order.id) + '/complete', {
        method: 'PUT',
        body: JSON.stringify({ acceptanceKey: order.completionAcceptanceKey, ...values }),
      });
      const completion = readCompletion(res.order?.completion);
      if (res.success && completion) {
        showSuccess(completionStatusText(completion.status));
      } else {
        // حساب مسدود: دیالوگ و خروج را useAccountBlockedLogout نشان می‌دهد؛ دیالوگ دوم لازم نیست.
        if (!isAccountBlockedResponse(res)) showActionError(res.message || 'ثبت اتمام سفارش انجام نشد.');
      }
    } catch {
      showActionError('نتیجه ثبت مشخص نیست. فهرست سفارش‌ها را بازخوانی کنید؛ مقدار واردشده حفظ شده است.');
    } finally {
      endOrderAction(order.id);
      void fetchOrders('after-action');
    }
  };

  const handleCallCustomer = (order: NativeOrder) => {
    if (!canCallWorkerCustomer(order.status, order.phone)) return;
    Linking.openURL('tel:' + order.phone);
  };

  const { active: activeJobs, history: jobHistory } = partitionWorkerJobs(myAcceptedOrders);
  const reviewJobs = jobHistory.filter((order) => order.status === 'CANCEL_REQUESTED');
  const closedJobs = jobHistory.filter((order) => order.status !== 'CANCEL_REQUESTED');

  const badgeStyleFor = (tone: WorkerStatusTone) =>
    tone === 'cancelled' ? styles.cancelledBadge : tone === 'completed' ? styles.completedBadge : tone === 'active' ? styles.inProgressBadge : styles.neutralBadge;
  const badgeTextStyleFor = (tone: WorkerStatusTone) =>
    tone === 'cancelled' ? styles.cancelledBadgeText : tone === 'completed' ? styles.completedBadgeText : tone === 'active' ? styles.inProgressBadgeText : styles.neutralBadgeText;

  const renderJobCard = (order: NativeOrder) => {
    const active = isActiveWorkerJob(order.status);
    const tone = workerStatusTone(order.status);
    const busy = busyOrderIds.includes(order.id);
    const deadlineNote = order.extension ? extensionDeadlineText(order.agreedStartAt, (order.durationHours || 0) + order.extension.approvedHours) : null;
    return (
      <View key={order.id} style={[styles.orderCard, active ? styles.myJobCard : styles.historyCard]}>
        <View style={styles.cardTop}>
          <View style={badgeStyleFor(tone)}>
            <Text style={badgeTextStyleFor(tone)} typographyRole="preserve">{workerStatusLabel(order.status)}</Text>
          </View>
          <View style={styles.titleArea}>
            <Text style={[styles.serviceTitle, { alignSelf: 'stretch' }]} typographyRole="heading">{order.serviceTitle}</Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <MapPin size={16} color={active ? '#059669' : '#94a3b8'} />
          {active ? (
            <Text style={styles.infoText} typographyRole="preserve">
              {order.district ? <Text style={styles.boldText} typographyRole="preserve">{order.district}: </Text> : null}
              {order.address || 'بدون آدرس'}
            </Text>
          ) : (
            <Text style={styles.infoText} typographyRole="preserve">{order.district || 'محدوده نامشخص'}</Text>
          )}
        </View>
        {active && order.orderLocation ? <OrderLocationButton point={order.orderLocation} /> : null}

        <View style={styles.infoRow}>
          <Clock size={16} color={active ? '#059669' : '#94a3b8'} />
          <Text style={styles.infoText} typographyRole="preserve">{order.date} | {order.timeSlot}</Text>
        </View>

        {order.status === 'CANCEL_REQUESTED' ? (
          <Text style={styles.noteText} typographyRole="paragraph">درخواست لغو این سفارش در حال بررسی است. تا پایان بررسی کار را ادامه ندهید.</Text>
        ) : null}

        {canCallWorkerCustomer(order.status, order.phone) ? (
          <View style={styles.actionButtonsRow}>
            <Pressable
              onPress={() => handleCallCustomer(order)}
              style={styles.callButton}
            >
              <Phone size={16} color="#fff" />
              <Text style={styles.callButtonText} typographyRole="preserve">تماس با مشتری ({toPersianDigits(order.phone || '')})</Text>
            </Pressable>
          </View>
        ) : null}

        {order.publicTierBadge ? <Text style={styles.noteText} typographyRole="paragraph">سطح مشتری: {order.publicTierBadge.label}</Text> : null}
        {order.publicTierBadge?.summary ? <Text style={styles.noteText} typographyRole="paragraph">{order.publicTierBadge.summary}</Text> : null}
        <View style={styles.cardFooter}>
          <View style={styles.wageBox}>
            <Text style={styles.wageValue} typographyRole="preserve">
              {workerPriceLine(order.serviceId, order.rawPrice, (amount) => formatStoredAmount(amount, order.currencyUnit), order.priceStatus)}
            </Text>
          </View>
        </View>
        {canReportWorkerStart(order.status, order.startReported, order.startAcceptanceKey) ? (
          <Pressable
            onPress={() => confirmReportStart(order)}
            disabled={busy}
            style={[styles.startButton, busy && styles.buttonDisabled]}
            accessibilityRole="button"
            accessibilityLabel="ثبت شروع کار"
            accessibilityState={{ disabled: busy }}
          >
            <Text style={styles.completeButtonText} typographyRole="preserve">{busy ? 'در حال ثبت...' : 'ثبت شروع کار'}</Text>
          </Pressable>
        ) : active && order.startReported ? (
          <Text style={styles.startStatusText} typographyRole="paragraph">شروع کار اعلام شده است.</Text>
        ) : null}
        {order.extension && (deadlineNote || order.extension.pending || order.extension.approvedHours > 0) && !order.completion ? (
          <View>
            {deadlineNote ? <Text style={[styles.noteText, styles.completionLabel]} typographyRole="paragraph">{deadlineNote}</Text> : null}
            <Text style={[styles.noteText, styles.completionLabel]} typographyRole="preserve">دستمزد ساعت اضافه: {formatStoredAmount(order.extension.rate, order.currencyUnit)}</Text>
            {order.extension.approvedHours > 0 ? <Text style={[styles.noteText, styles.completionLabel]} typographyRole="preserve">ساعت اضافهٔ تأییدشده: {toPersianDigits(order.extension.approvedHours)}</Text> : null}
            {order.extension.pending ? (
              <>
                <Text style={[styles.noteText, styles.completionLabel]} typographyRole="paragraph">مشتری یک ساعت اضافه درخواست کرده است.</Text>
                <View style={styles.extensionActions}>
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => void respondToExtension(order, "yes")} style={[styles.completeButtonFull, styles.extensionAction, busy && styles.buttonDisabled]}>
                    <Text style={styles.completeButtonText} typographyRole="preserve">پذیرش تمدید</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => void respondToExtension(order, "no")} style={[styles.completeButtonFull, styles.extensionAction, styles.extensionDecline, busy && styles.buttonDisabled]}>
                    <Text style={[styles.completeButtonText, styles.extensionDeclineText]} typographyRole="preserve">رد تمدید</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        ) : null}
        {order.completion ? <Text style={styles.startStatusText} typographyRole="paragraph">{completionStatusText(order.completion.status)}</Text> : null}
        {canCompleteWorkerOrder(order.status, order.startStatus) && (!order.completion || order.completion.status === 'rejected') && order.completionAcceptanceKey ? (
          <View>
            {order.serviceId === STAIR_SERVICE ? (
              <Text style={styles.noteText} typographyRole="paragraph">مبلغ نهایی طبق سفارش: {formatStoredAmount(order.rawPrice, order.currencyUnit)}</Text>
            ) : <>
            {(order.durationHours || 0) > 0 ? (
              <>
                <Text style={[styles.noteText, styles.completionLabel]} typographyRole="heading">ساعات واقعی کار</Text>
                <TextInput accessibilityLabel="ساعات واقعی کار" keyboardType="decimal-pad" editable={!busy}
                  onFocus={event => revealCompletionInput(event.nativeEvent.target)}
                  value={completionDrafts[order.id]?.hours || ''} onChangeText={value => setCompletionDraft(order.id, 'hours', value)} style={[styles.completionInput, styles.hoursInput]} />
              </>
            ) : null}
            {order.extension ? (
              <Text style={[styles.noteText, styles.completionLabel]} typographyRole="preserve">مبلغ محاسبه‌شده: {formatStoredAmount(order.extension.total, order.currencyUnit)}</Text>
            ) : <>
            <Text style={[styles.noteText, styles.completionLabel]} typographyRole="preserve">مبلغ نهایی کل کار ({displayCurrencyUnit(order.currencyUnit ?? '') || 'تومان'})، پیش از کسر کمیسیون</Text>
            <TextInput accessibilityLabel="مبلغ نهایی کل کار" placeholder="مبلغ نهایی" keyboardType="number-pad" editable={!busy}
              onFocus={event => revealCompletionInput(event.nativeEvent.target)}
              value={completionDrafts[order.id]?.amount || ''} onChangeText={value => setCompletionDraft(order.id, 'amount', value)} style={styles.completionInput} />
            </>}
            </>}
          <Pressable
            onPress={() => confirmCompleteOrder(order)}
            disabled={busy}
            style={[styles.completeButtonFull, busy && styles.buttonDisabled]}
            accessibilityRole="button"
            accessibilityLabel="اتمام کار"
            accessibilityState={{ disabled: busy }}
          >
            <Text style={styles.completeButtonText} typographyRole="preserve">{busy ? 'در حال ثبت...' : 'اتمام کار'}</Text>
          </Pressable>
          </View>
        ) : null}
      </View>
    );
  };

  const filteredOrders = availableOrders.filter(order => {
    if (activeCategory === 'all') return true;
    return order.category === activeCategory;
  });

  const selectedOrder = availableOrders.find((order) => order.id === selectedOrderId);
  const listError = ordersState.sessionExpired ? ordersState.error : activeTab === 'available' ? ordersState.availableError : activeTab === 'my_jobs' ? ordersState.mineError : null;
  const ordersError = listError ? (
        <View style={styles.alertError}>
          <Text style={styles.alertErrorText} typographyRole="paragraph">{listError}</Text>
          {ordersState.sessionExpired ? (
            onSessionExpired ? (
              <Pressable onPress={onSessionExpired} style={styles.retryButton} accessibilityRole="button">
                <Text style={styles.retryButtonText} typographyRole="preserve">ورود دوباره</Text>
              </Pressable>
            ) : null
          ) : (
            <Pressable
              onPress={() => void fetchOrders('manual')}
              disabled={loading}
              style={[styles.retryButton, loading && styles.buttonDisabled]}
              accessibilityRole="button"
            >
              <Text style={styles.retryButtonText} typographyRole="preserve">تلاش دوباره</Text>
            </Pressable>
          )}
        </View>
      ) : null;

  return (
    <View style={styles.container}>
      <View style={[styles.container, selectedOrderId !== null && styles.hidden]}>
      <View style={styles.headerBar}>
        <View style={styles.workerProfile}>
          <View style={styles.avatarBox}>
            <Briefcase size={22} color={colors.teal} />
          </View>
          <View>
            <View style={styles.nameRow}>
              <Text style={styles.workerName} typographyRole="heading">{user?.name || ''}</Text>
              <View style={styles.onlineBadge}>
                <View style={styles.onlineDot} />
                <Text style={styles.onlineText} numberOfLines={1} typographyRole="preserve">آمادهٔ کار</Text>
              </View>
            </View>
            <Text style={styles.workerSub} typographyRole="preserve">مشاهده و پذیرش سفارشات</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {onSwitchToCustomer && (
            <Pressable onPress={onSwitchToCustomer} style={styles.switchButton}>
              <User size={14} color={colors.teal} />
              <Text style={styles.switchButtonText} typographyRole="preserve">رفتن به پنل مشتری</Text>
            </Pressable>
          )}
          {onLogout && (
            <Pressable onPress={onLogout} style={styles.logoutButton}>
              <Text style={styles.logoutButtonText} typographyRole="preserve">خروج</Text>
            </Pressable>
          )}
        </View>
      </View>

      {successAlert && (
        <View style={styles.alertSuccess} accessibilityLiveRegion="polite">
          <CheckCircle size={18} color="#059669" />
          <Text style={styles.alertSuccessText} typographyRole="paragraph">{successAlert}</Text>
        </View>
      )}

      <View style={styles.tabBar}>
        <Pressable
          onPress={() => setActiveTab('available')}
          style={[styles.tabItem, activeTab === 'available' && styles.tabItemActive]}
        >
          <Text
            style={[styles.tabText, activeTab === 'available' && styles.tabTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
           typographyRole="preserve">
            سفارش‌های جدید ({toPersianDigits(availableOrders.length)})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('my_jobs')}
          style={[styles.tabItem, activeTab === 'my_jobs' && styles.tabItemActive]}
        >
          <Text
            style={[styles.tabText, activeTab === 'my_jobs' && styles.tabTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
           typographyRole="preserve">
            کارهای من ({toPersianDigits(activeJobs.length)})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('wallet')}
          style={[styles.tabItem, activeTab === 'wallet' && styles.tabItemActive]}
        >
          <Text
            style={[styles.tabText, activeTab === 'wallet' && styles.tabTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
           typographyRole="preserve">
            کیف پول
          </Text>
        </Pressable>
      </View>

      {activeTab === 'available' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoryViewport}
          contentContainerStyle={[styles.categoryScroll, { flexDirection: 'row-reverse' }]}
        >
          {[
            { id: 'all', label: 'همهٔ تخصص‌ها' },
            { id: 'cleaner', label: 'نظافت منزل' },
            { id: 'hourly_laborer', label: 'کارگر ساعتی' },
          ].map(cat => (
            <Pressable
              key={cat.id}
              onPress={() => setActiveCategory(cat.id as SpecialistCategory)}
              style={[
                styles.categoryChip,
                activeCategory === cat.id && styles.categoryChipActive
              ]}
            >
              <Text
                style={[
                  styles.categoryChipText,
                  activeCategory === cat.id && styles.categoryChipTextActive,
                ]}
               typographyRole="preserve">
                {cat.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {ordersError}

      {loading && <ActivityIndicator size="large" color={colors.teal} style={{marginTop: 20}} />}

      <ScrollView ref={jobList} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.listContent, activeTab === 'available' && styles.availableListContent]} showsVerticalScrollIndicator={false}>
        {!loading && activeTab === 'available' ? (
          filteredOrders.length === 0 ? (
            listError ? null : <View style={styles.emptyBox}>
              <CheckCircle size={40} color={colors.teal} />
              <Text style={[[styles.emptyTitle, { alignSelf: 'stretch' }], { textAlign: 'auto' }]} typographyRole="iconHeading">سفارشی برای پذیرش موجود نیست</Text>
            </View>
          ) : (
            filteredOrders.map(order => (
              <WorkerAvailableOrderCard key={order.id} order={order} onOpen={setSelectedOrderId} />
            ))
          )
        ) : !loading && activeTab === 'my_jobs' ? (
          myAcceptedOrders.length === 0 ? (
            listError ? null : <View style={styles.emptyBox}>
              <Briefcase size={40} color={colors.teal} />
              <Text style={[[styles.emptyTitle, { alignSelf: 'stretch' }], { textAlign: 'auto' }]} typographyRole="iconHeading">هنوز سفارشی نپذیرفته‌اید</Text>
            </View>
          ) : (
            <>
              {reviewJobs.map(renderJobCard)}
              {activeJobs.length === 0 && reviewJobs.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Briefcase size={40} color={colors.teal} />
                  <Text style={[[styles.emptyTitle, { alignSelf: 'stretch' }], { textAlign: 'auto' }]} typographyRole="iconHeading">کار فعالی ندارید</Text>
                </View>
              ) : (
                activeJobs.map(renderJobCard)
              )}
              {closedJobs.length > 0 ? (
                <>
                  <Text style={styles.historyTitle} typographyRole="heading">سوابق (انجام‌شده و لغوشده)</Text>
                  {closedJobs.map(renderJobCard)}
                </>
              ) : null}
            </>
          )
        ) : activeTab === 'wallet' ? (
          <>
            <WorkerIncomeReportNativePanel />
            <WorkerWalletNativePanel />
          </>
        ) : null}
      </ScrollView>
      </View>
      {selectedOrderId !== null ? (
        <WorkerAvailableOrderDetails
          order={selectedOrder}
          busy={busyOrderIds.includes(selectedOrderId)}
          loading={loading}
          notice={ordersError}
          onBack={() => setSelectedOrderId(null)}
          onAccept={(order) => void handleAcceptOrder(order)}
          onDecline={(order) => void handleDeclineDirectRequest(order)}
        />
      ) : null}
    </View>
  );
};

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false };

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  availableListContent: { gap: 8, paddingTop: 12 },
  extensionActions: { flexDirection: 'row-reverse', gap: 8 },
  extensionAction: { flex: 1 },
  extensionDecline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.teal },
  extensionDeclineText: { color: colors.teal },
  completionLabel: { textAlign: 'center', marginTop: 12, marginBottom: 4 },
  hoursInput: { width: 116, maxWidth: '100%', alignSelf: 'center', minHeight: 44, textAlign: 'center' },
  completionInput: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, marginVertical: 6, textAlign: 'right', color: '#0f172a' },
  container: { flex: 1, backgroundColor: colors.bg
  },
  alertError: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: 'rgba(239, 68, 68, 0.08)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)'
  },
  alertErrorText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    flex: 1, color: '#b91c1c', fontSize: 13, textAlign: 'right'
  },
  retryButton: { backgroundColor: '#ef4444', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
    minHeight: 44,
  },
  retryButtonText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#ffffff', fontSize: 12,
  },
  headerBar: { backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16
  },
  workerProfile: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 12
  },
  avatarBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center'
  },
  nameRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8
  },
  workerName: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 16, color: colors.text, textAlign: 'right'
  },
  onlineBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, backgroundColor: 'rgba(13, 148, 136, 0.12)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(13, 148, 136, 0.25)'
  },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.teal
  },
  onlineText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.teal, fontSize: 10,
  },
  workerSub: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 11, color: colors.muted, textAlign: 'right', marginTop: 2
  },
  headerActions: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8
  },
  switchButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, backgroundColor: colors.teal, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10,
    minHeight: 44,
  },
  switchButtonText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.white, fontSize: 11,
  },
  logoutButton: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10,
    minHeight: 44,
  },
  logoutButtonText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 11,
  },
  alertSuccess: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, backgroundColor: '#d1fae5', borderWidth: 1, borderColor: '#6ee7b7', padding: 12, marginHorizontal: 16, marginTop: 12, borderRadius: 14
  },
  alertSuccessText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#065f46', fontSize: 12, flex: 1, textAlign: 'right'
  },
  tabBar: { flexDirection: 'row-reverse', justifyContent: 'space-evenly', alignItems: 'center', backgroundColor: colors.white, marginHorizontal: 16, marginTop: 12, borderRadius: 14, paddingVertical: 4, paddingHorizontal: 8, borderWidth: 1, borderColor: colors.border, ...shadowSm
  },
  tabItem: { flexShrink: 1, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10,
    minHeight: 44,
  },
  tabItemActive: { backgroundColor: colors.teal
  },
  tabText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 12, textAlign: 'center', flexShrink: 1,
  },
  tabTextActive: { color: colors.white
  },
  categoryViewport: { flexGrow: 0, flexShrink: 0 },
  categoryScroll: { paddingHorizontal: 16, paddingVertical: 12, gap: 8, flexDirection: 'row-reverse', alignItems: 'center'
  },
  categoryChip: { flexShrink: 0, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
    minHeight: 44,
  },
  categoryChipActive: { backgroundColor: colors.teal, borderColor: colors.teal
  },
  categoryChipText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 12,
  },
  categoryChipTextActive: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.white,
  },
  listContent: { padding: 16, paddingBottom: 40, gap: 14
  },
  emptyBox: { backgroundColor: colors.white, borderRadius: 24, padding: 24, alignItems: 'center', justifyContent: 'center', marginTop: 20, ...shadowMd
  },
  emptyTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.text, fontSize: 17, marginTop: 12, marginBottom: 6,
    textAlign: 'center',
  },
  emptyDesc: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 18
  },
  orderCard: { backgroundColor: colors.white, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border, ...shadowMd
  },
  myJobCard: { borderLeftWidth: 4, borderLeftColor: colors.teal
  },
  cardTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 10
  },
  titleArea: { flex: 1, alignItems: 'flex-end'
  },
  serviceTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 14, color: colors.text, textAlign: 'center'
  },
  badgeBox: { backgroundColor: colors.tealSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8
  },
  badgeText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.teal, fontSize: 10,
  },
  inProgressBadge: { backgroundColor: '#d1fae5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8
  },
  inProgressBadgeText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#047857', fontSize: 10,
  },
  completedBadge: { backgroundColor: colors.tealSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8
  },
  completedBadgeText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.teal, fontSize: 10,
  },
  cancelledBadge: { backgroundColor: '#fee2e2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8
  },
  cancelledBadgeText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#b91c1c', fontSize: 10,
  },
  neutralBadge: { backgroundColor: colors.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: colors.border
  },
  neutralBadgeText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 10,
  },
  historyCard: { opacity: 0.85
  },
  historyTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8
  },
  buttonDisabled: { opacity: 0.6
  },
  infoRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 8
  },
  infoText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12, color: colors.muted, textAlign: 'right', flex: 1
  },
  boldText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.text
  },
  noteBox: { backgroundColor: colors.bg, borderRadius: 10, padding: 8, marginBottom: 12, borderWidth: 1, borderColor: colors.border
  },
  noteText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: colors.muted, fontSize: 11, textAlign: 'right'
  },
  actionButtonsRow: { marginTop: 4, marginBottom: 10
  },
  callButton: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.teal, borderRadius: 12, paddingVertical: 10,
    minHeight: 44,
  },
  callButtonText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.white, fontSize: 12,
  },
  cardFooter: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 4
  },
  wageBox: { alignItems: 'flex-end'
  },
  wageLabel: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 10, color: colors.muted
  },
  wageValue: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 14, color: colors.teal
  },
  acceptButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: colors.teal, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
    minHeight: 44,
  },
  acceptButtonText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.white, fontSize: 12,
  },
  completeButton: { backgroundColor: colors.teal, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
    minHeight: 44,
  },
  startButton: { alignSelf: 'center', minWidth: 116, maxWidth: '100%', marginTop: 10, backgroundColor: colors.teal, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center',
    minHeight: 44,
  },
  startStatusText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    marginTop: 10, fontSize: 12, color: colors.teal, textAlign: 'right'
  },
  completeButtonFull: {
    marginTop: 10,
    backgroundColor: colors.teal,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  completeButtonText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.white, fontSize: 11,
  }});

/** نسخهٔ مستقل برای نماهایی که پوستهٔ اپ متخصص را ندارند (NativeAppContainer). */
export const NativeWorkerPortalStandalone: React.FC<Omit<NativeWorkerPortalProps, 'orders'>> = (props) => {
  const orders = useWorkerOrders<NativeOrder>(props.user?.id, mapWorkerOrder);
  return <NativeWorkerPortal {...props} orders={orders} />;
};
