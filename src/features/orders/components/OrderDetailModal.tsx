import { completionStatusText } from '../services/completionInput';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  Linking,
  Alert,
  TextInput
} from 'react-native';
import { BottomSheetModal } from '../../../components/native/BottomSheetModal';
import { useSheetKeyboard } from '../../../components/native/useSheetKeyboard';
import { SUPPORT_TEL_URL } from '../../support';
import { RTL_SINGLE_LINE_INPUT } from '../../../components/native/rtlInput';
import { type, colors } from '../../../theme';
import {
  X,
  Phone,
  MapPin,
  Calendar,
  Clock,
  User,
  Star,
  Receipt,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react-native';
import type { OrderItem } from '../types/order';
import { isOrderCancellable, orderService, type CancelQuote } from '../services/orderService';
import { formatStoredAmount, orderDisplayAmount } from '../services/money';
import { formatSubmittedAddress } from '../services/orderPayload';
import { OrderStatusBadge } from './OrderStatusBadge';
import { OrderTrackingTimeline } from './OrderTrackingTimeline';
import { OrderTrialPayment } from './OrderTrialPayment';
import { orderAmountLabel, paymentStatusDisplay } from '../orderStatusLabels';
import { customerTierLabel } from '../../../utils/pricing';
import { describeServiceOptions } from '../../../components/native/workerServiceCategory';
import { toPersianDigits } from '../../../utils/jalaliDateOptions';
import { displayServiceTitle } from '../serviceTitleDisplay';
import { AppText as Text } from '../../../theme/AppText';

interface OrderDetailModalProps {
  order: OrderItem | undefined;
  visible: boolean;
  onClose: () => void;
  onOpenRating: (orderId: string) => void;
  onCancelOrder: (
    orderId: string,
    reason?: string,
    confirmQuote?: CancelQuote,
  ) => Promise<{ success: boolean; error?: string; needsConfirmation?: boolean; message?: string; quote?: CancelQuote }>;
  onRespondToCompletion: (orderId: string, answer: 'yes' | 'no', requestId: string) => Promise<{ success: boolean; error?: string }>;
  onRespondToStart: (orderId: string, answer: 'yes' | 'no', promptEventId: string) => Promise<{ success: boolean; error?: string }>;
  /** Opened from the card's «لغو»: start with the cancel prompt open. */
  openCancelPrompt?: boolean;
  onExtensionAnswered?: () => void;
}

const RECURRING_TITLES: Record<string, string> = {
  ONE_TIME: 'یک‌بار',
  WEEKLY: 'هفتگی',
  BIWEEKLY: 'هر دو هفته یک‌بار',
  MONTHLY: 'ماهانه',
};

const GENDER_TITLES: Record<string, string> = {
  FEMALE: 'خانم',
  MALE: 'آقا',
  NO_PREFERENCE: 'بدون ترجیح',
};

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  order,
  visible,
  onClose,
  onOpenRating,
  onCancelOrder,
  onRespondToStart,
  onRespondToCompletion,
  openCancelPrompt,
  onExtensionAnswered,
}) => {
  const [showCancelPrompt, setShowCancelPrompt] = useState(Boolean(openCancelPrompt) && isOrderCancellable(order?.status ?? 'UNKNOWN'));
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [isRespondingToExtension, setIsRespondingToExtension] = useState(false);
  const [isRespondingToCompletion, setIsRespondingToCompletion] = useState(false);
  const [isRespondingToStart, setIsRespondingToStart] = useState(false);
  const [cancelPreview, setCancelPreview] = useState('');
  const [pendingQuote, setPendingQuote] = useState<CancelQuote | null>(null);
  const sheetKb = useSheetKeyboard(visible);
  const sheetScrollRef = sheetKb.scrollRef;

  // The cancel box is appended at the end of the details; bring it (and its reason input) into view.
  useEffect(() => {
    setCancelPreview('');
    setPendingQuote(null);
  }, [order?.id]);

  useEffect(() => {
    if (!showCancelPrompt) return undefined;
    // Second try: when opened straight from the card the sheet is still sliding in at 120 ms.
    const timers = [120, 450].map((ms) => setTimeout(() => sheetScrollRef.current?.scrollToEnd({ animated: true }), ms));
    return () => timers.forEach(clearTimeout);
  }, [showCancelPrompt, sheetScrollRef]);

  if (!order) return null;

  const isCancellable = isOrderCancellable(order.status);
  const isCompleted = order.status === 'COMPLETED';
  const paymentDisplay = paymentStatusDisplay(order.paymentStatus);
  const pricing = order.pricing;
  const subtotal = pricing?.subtotal ?? pricing?.total ?? 0;
  const earlyBirdAmount = pricing?.earlyBirdDiscountAmount ?? 0;
  const earlyBirdRate = pricing?.earlyBirdDiscountRate ?? 0;
  const tierAmount = pricing?.tierDiscountAmount ?? 0;
  const recurringAmount = pricing?.recurringDiscountAmount ?? 0;
  const totalAmount = orderDisplayAmount(order, pricing?.total ?? subtotal);
  const dateLabel = order.dateLabel || [
    order.date?.dayOfWeek,
    order.date?.dayOfMonth,
    order.date?.monthName,
  ]
    .filter((part) => part !== undefined && part !== null && part !== 0 && String(part).trim() !== '' && String(part).trim() !== '—')
    .join(' ') || '—';
  const timeLabel =
    order.timeSlot?.label ||
    [order.timeSlot?.startTime, order.timeSlot?.endTime].filter(Boolean).join(' الی ') ||
    '—';
  const durationLabel = order.durationHours > 0 ? ` (${toPersianDigits(order.durationHours)} ساعت)` : '';
  const addressLine = formatSubmittedAddress(order.address) || '—';
  const recipientLabel = [
    order.address?.recipientName || '—',
    order.address?.contactPhone ? `(${toPersianDigits(order.address.contactPhone)})` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleCallSupport = () => {
    void Linking.openURL(SUPPORT_TEL_URL);
  };

  const respondToStart = async (answer: 'yes' | 'no') => {
    if (isRespondingToStart || !order.startPrompt || !order.startPromptEventId || order.status === 'CANCEL_REQUESTED') return;
    setIsRespondingToStart(true);
    try {
      const result = await onRespondToStart(order.id, answer, order.startPromptEventId);
      if (!result.success) Alert.alert('ثبت پاسخ انجام نشد', result.error || 'لطفاً دوباره تلاش کنید.');
    } catch {
      Alert.alert('خطای ارتباط', 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.');
    } finally {
      setIsRespondingToStart(false);
    }
  };

  const respondToCompletion = async (answer: 'yes' | 'no') => {
    if (isRespondingToCompletion || order.completion?.status !== 'pending' || order.status === 'CANCEL_REQUESTED') return;
    setIsRespondingToCompletion(true);
    try {
      const result = await onRespondToCompletion(order.id, answer, order.completion.requestId);
      if (!result.success) Alert.alert('ثبت پاسخ انجام نشد', result.error || 'لطفاً دوباره تلاش کنید.');
    } catch {
      Alert.alert('خطای ارتباط', 'نتیجه ثبت پاسخ مشخص نیست. سفارش را بازخوانی کنید.');
    } finally { setIsRespondingToCompletion(false); }
  };

  const extension = order.extension;
  const pendingExtension = extension?.pending;
  const requestExtension = async () => {
    if (!extension?.canRequest || pendingExtension || isRespondingToExtension) return;
    setIsRespondingToExtension(true);
    try {
      const result = await orderService.requestExtension(order.id, extension.version, extension.total + extension.rate);
      if (!result.success) Alert.alert('ارسال درخواست انجام نشد', result.error);
      onExtensionAnswered?.();
    } catch {
      Alert.alert('خطای ارتباط', 'نتیجه مشخص نیست. سفارش را بازخوانی کنید.');
    } finally { setIsRespondingToExtension(false); }
  };

  const handleConfirmCancel = async () => {
    setIsCancelling(true);
    try {
      const res = await onCancelOrder(order.id, cancelReason.trim() || undefined, pendingQuote || undefined);
      if (res.success) {
        setShowCancelPrompt(false);
        setCancelReason('');
        setCancelPreview('');
        setPendingQuote(null);
      } else if (res.needsConfirmation && res.quote) {
        setPendingQuote(res.quote);
        setCancelPreview(res.message || '');
      } else {
        Alert.alert('خطا', res.error || 'امکان لغو سفارش وجود ندارد.');
      }
    } finally {
      setIsCancelling(false);
    }
  };

  // پایان کارِ منتظر پاسخ مشتری، مثل تأیید شروع، بیرون از اسکرول و همیشه دیدنی است؛
  // پس از پاسخ، همان کادر به‌عنوان اطلاعات داخل اسکرول می‌ماند (تست گوشی ۲۱ نوامبر ۲۰۲۶).
  const completionNeedsAnswer = order.completion?.status === 'pending' && order.status !== 'CANCEL_REQUESTED';
  const completionBox = order.completion ? (
    <View style={styles.startPromptBox}>
      <Text style={styles.startPromptTitle} typographyRole="heading">پایان کار و مبلغ نهایی</Text>
      {order.completion.actualHours !== null ? <Text style={styles.startPromptDescription} typographyRole="paragraph">ساعات واقعی اعلام‌شده: {toPersianDigits(order.completion.actualHours)}</Text> : null}
      <Text style={styles.startPromptDescription} typographyRole="paragraph">مبلغ نهایی اعلام‌شده: {formatStoredAmount(order.completion.finalAmount, order.quoteCurrencyUnit)}</Text>
      <Text style={styles.startPromptDescription} typographyRole="paragraph">{completionStatusText(order.completion.status, 'customer')}</Text>
      {completionNeedsAnswer ? (
        <View style={styles.completionPromptActions}>
          <Pressable accessibilityRole="button" disabled={isRespondingToCompletion} onPress={() => void respondToCompletion('yes')} style={styles.completionPromptYes}>
            <Text style={styles.startPromptYesText} typographyRole="preserve">{isRespondingToCompletion ? 'در حال ثبت...' : 'تأیید پایان کار و مبلغ'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={isRespondingToCompletion} onPress={() => void respondToCompletion('no')} style={styles.completionPromptNo}>
            <Text style={styles.startPromptNoText} typographyRole="preserve">موافق نیستم؛ بررسی مدیر</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  ) : null;

  return (
    <BottomSheetModal visible={visible} onRequestClose={onClose}>
      {(bottomInset) => {
      const sheetLayout = sheetKb.layout(bottomInset);
      // Keyboard open (Android): the sheet sits on the keyboard and only uses the space above it
      // (measured overlay, so it also fits when the system itself resized the window).
      const keyboardSize = sheetLayout.keyboardOpen
        ? { height: sheetLayout.maxHeight(0.92), maxHeight: sheetLayout.maxHeight(0.92) }
        : null;
      return (
      <View style={[styles.overlay, { paddingBottom: sheetLayout.liftBottom }]} onLayout={sheetKb.onOverlayLayout}>
        <View style={[styles.container, { paddingBottom: sheetLayout.contentBottomInset }, keyboardSize]}>
          {/* Header */}
          <View style={styles.header}>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#475569" />
            </Pressable>
            <View style={styles.headerTitleWrap}>
              <View style={styles.headerTopRow}>
                <Text style={[styles.headerTitle, { flex: 1 }]} typographyRole="heading">جزئیات سفارش</Text>
                <OrderStatusBadge status={order.status} size="sm" />
              </View>
              {dateLabel !== '—' ? <Text style={[styles.headerSubtitle, { alignSelf: 'stretch' }]} typographyRole="preserve">{dateLabel}</Text> : null}
            </View>
          </View>

          <ScrollView
            ref={sheetKb.scrollRef}
            onScroll={sheetKb.onScroll}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Service Title Box */}
            <View style={styles.serviceBox}>
              <View style={styles.serviceIconWrap}>
                <Sparkles size={20} color={colors.teal} />
              </View>
              <View style={styles.serviceTextWrap}>
                <Text style={[styles.serviceTitle, { textAlign: 'right' }]} typographyRole="iconHeading">{displayServiceTitle(order.serviceTitle)}</Text>
                {Boolean(order.serviceSubtitle) && (
                  <Text style={styles.serviceSubtitle} typographyRole="paragraph">{order.serviceSubtitle}</Text>
                )}
              </View>
            </View>

            {/* Tracking Timeline */}
            <View style={styles.card}>
              <Text style={styles.cardHeading} typographyRole="heading">وضعیت و پیگیری زنده</Text>
              <OrderTrackingTimeline events={order.timeline} />
            </View>

            {/* Cleaner Card */}
            {Boolean(order.cleaner) && (
              <View style={styles.card}>
                <Text style={styles.cardHeading} typographyRole="heading">اطلاعات متخصص نظافت</Text>
                <View style={styles.cleanerRow}>
                  <View style={styles.cleanerAvatar}>
                    <User size={26} color={colors.teal} />
                  </View>
                  <View style={styles.cleanerInfo}>
                    <Text style={styles.cleanerName} typographyRole="preserve">
                      {order.cleaner?.name || 'اطلاعات متخصص روی سفارش ثبت نشده'}
                    </Text>
                    {typeof order.cleaner?.rating === 'number' || typeof order.cleaner?.completedJobsCount === 'number' ? (
                      <View style={styles.cleanerRatingRow}>
                        {typeof order.cleaner?.rating === 'number' ? (
                          <>
                            <Star size={13} color="#f59e0b" fill="#f59e0b" />
                            <Text style={styles.cleanerRatingText} typographyRole="preserve">
                              {order.cleaner.rating.toLocaleString('fa-IR')}
                            </Text>
                          </>
                        ) : null}
                        {typeof order.cleaner?.completedJobsCount === 'number' ? (
                          <Text style={styles.cleanerJobsText} typographyRole="preserve">
                            ({order.cleaner.completedJobsCount.toLocaleString('fa-IR')} سفارش موفق)
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>
            )}

            {/* Booking Details (Time & Address) */}
            <View style={styles.card}>
              <Text style={styles.cardHeading} typographyRole="heading">اطلاعات زمان و آدرس</Text>
              <View style={styles.infoRow}>
                <Calendar size={15} color={colors.teal} />
                <Text style={styles.infoLabel} typographyRole="preserve">تاریخ رزرو:</Text>
                <Text style={styles.infoValue} typographyRole="preserve">{dateLabel}</Text>
              </View>
              <View style={styles.infoRow}>
                <Clock size={15} color={colors.teal} />
                <Text style={styles.infoLabel} typographyRole="preserve">ساعت و مدت:</Text>
                <Text style={styles.infoValue} typographyRole="preserve">
                  {timeLabel}
                  {durationLabel}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <User size={15} color={colors.teal} />
                <Text style={styles.infoLabel} typographyRole="preserve">جنسیت متخصص:</Text>
                <Text style={styles.infoValue} typographyRole="preserve">
                  {GENDER_TITLES[order.genderPreference] || 'بدون ترجیح'}
                </Text>
              </View>
              {describeServiceOptions(order.serviceId, order.serviceOptions).map((option) => (
                  <View key={option.key} style={styles.infoRow}>
                    <Sparkles size={15} color={colors.teal} />
                    <Text style={styles.infoLabel} typographyRole="preserve">{option.label}{option.label.endsWith('؟') ? '' : ':'}</Text>
                    <Text style={styles.infoValue} typographyRole="preserve">{option.value}</Text>
                  </View>
                ))}
              <View style={styles.infoRow}>
                <Sparkles size={15} color={colors.teal} />
                <Text style={styles.infoLabel} typographyRole="preserve">تناوب سفارش:</Text>
                <Text style={styles.infoValue} typographyRole="preserve">
                  {RECURRING_TITLES[order.recurringFrequency] || 'عادی'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <MapPin size={15} color={colors.teal} />
                <Text style={styles.infoLabel} typographyRole="preserve">محله و نشانی:</Text>
                <Text style={styles.infoValue} typographyRole="paragraph">{addressLine}</Text>
              </View>
              <View style={styles.infoRow}>
                <User size={15} color={colors.teal} />
                <Text style={styles.infoLabel} typographyRole="preserve">مشتری:</Text>
                <Text style={styles.infoValue} typographyRole="preserve">{recipientLabel}</Text>
              </View>
              {order.notes?.trim() ? (
                <Text style={styles.infoValue} typographyRole="paragraph">یادداشت سفارش: {order.notes.trim()}</Text>
              ) : null}
              {order.address?.addressNotes?.trim() ? (
                <Text style={styles.infoValue} typographyRole="paragraph">یادداشت آدرس: {order.address.addressNotes.trim()}</Text>
              ) : null}
            </View>

            {/* Financial Invoice Breakdown */}
            <View style={styles.card}>
              <View style={styles.cardHeadingRow}>
                <View pointerEvents="none" style={styles.sectionHeadingIcon}><Receipt size={17} color="#059669" /></View>
                <Text style={[[styles.cardHeading, styles.sectionHeadingWithIconText], { textAlign: 'center' }]} typographyRole="iconHeading">صورت‌حساب شفاف</Text>
              </View>
              <View style={styles.invoiceLine}>
                <Text style={styles.invoiceLabel} typographyRole="preserve">مبلغ پایه سرویس</Text>
                <Text style={styles.invoiceValue} typographyRole="preserve">
                  {formatStoredAmount(subtotal, order.quoteCurrencyUnit)}
                </Text>
              </View>

              {earlyBirdAmount > 0 && (
                <View style={[styles.invoiceLine, styles.discountRow]}>
                  <Text style={styles.discountLabel} typographyRole="preserve">
                    تخفیف رزرو زودهنگام ({toPersianDigits(Math.round(earlyBirdRate * 100))}٪)
                  </Text>
                  <Text style={styles.discountValue} typographyRole="preserve">
                    -{formatStoredAmount(earlyBirdAmount, order.quoteCurrencyUnit)}
                  </Text>
                </View>
              )}

              {tierAmount > 0 && (
                <View style={[styles.invoiceLine, styles.discountRow]}>
                  <Text style={styles.discountLabel} typographyRole="preserve">
                    تخفیف باشگاه مشتریان (سطح {customerTierLabel(order.customerTier) || '—'})
                  </Text>
                  <Text style={styles.discountValue} typographyRole="preserve">
                    -{formatStoredAmount(tierAmount, order.quoteCurrencyUnit)}
                  </Text>
                </View>
              )}

              {Boolean(pricing?.recurringDiscountDeferred) && (
                <Text style={styles.deferredHint} typographyRole="paragraph">
                  💡 تخفیف سفارش دوره‌ای طبق استاندارد از جلسه دوم لحاظ خواهد شد.
                </Text>
              )}

              {recurringAmount > 0 && (
                <View style={[styles.invoiceLine, styles.discountRow]}>
                  <Text style={styles.discountLabel} typographyRole="preserve">تخفیف سفارش دوره‌ای</Text>
                  <Text style={styles.discountValue} typographyRole="preserve">
                    -{formatStoredAmount(recurringAmount, order.quoteCurrencyUnit)}
                  </Text>
                </View>
              )}

              <View style={styles.totalDivider} />

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel} typographyRole="preserve">{orderAmountLabel(order.status, order.paymentStatus)}</Text>
                <Text style={styles.totalValue} typographyRole="preserve">
                  {formatStoredAmount(totalAmount, order.quoteCurrencyUnit)}
                </Text>
              </View>

              <View style={styles.paymentStatusBadge}>
                {paymentDisplay.tone === 'paid' ? (
                  <CheckCircle2 size={13} color="#059669" />
                ) : paymentDisplay.tone === 'failed' ? (
                  <AlertTriangle size={13} color="#dc2626" />
                ) : (
                  <Clock size={13} color="#d97706" />
                )}
                <Text style={styles.paymentStatusText} typographyRole="preserve">
                  وضعیت پرداخت: {paymentDisplay.label} • روش: {order.paymentMethod === 'ONLINE' ? 'اینترنتی' : 'نقدی'}
                </Text>
              </View>
            </View>

            {visible && order.status === 'COMPLETED' && order.paymentStatus === 'PENDING' ? <OrderTrialPayment key={order.id} orderId={order.id} /> : null}

            {/* Ratings / Feedback Section */}
            {Boolean(order.ratings?.customerRating) && (
              <View style={styles.card}>
                <Text style={styles.cardHeading} typographyRole="heading">نظر و امتیاز شما</Text>
                <View style={styles.ratingStarsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={18}
                      color={star <= (order.ratings?.customerRating || 0) ? '#f59e0b' : '#e2e8f0'}
                      fill={star <= (order.ratings?.customerRating || 0) ? '#f59e0b' : 'transparent'}
                    />
                  ))}
                  <Text style={styles.ratingScoreText} typographyRole="preserve">
                    {toPersianDigits(order.ratings?.customerRating ?? '')} از ۵
                  </Text>
                </View>
                {Boolean(order.ratings?.customerComment) && (
                  <Text style={styles.commentText} typographyRole="paragraph">
                    «{order.ratings?.customerComment}»
                  </Text>
                )}
                {Boolean(order.ratings?.customerTags?.length) && (
                  <View style={styles.tagsContainer}>
                    {order.ratings?.customerTags?.map((tag) => (
                      <View key={tag} style={styles.tagBadge}>
                        <Text style={styles.tagBadgeText} typographyRole="preserve">{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* Cancel Prompt Inline */}
            {showCancelPrompt && isCancellable && (
              <View style={styles.cancelBox}>
                <View style={styles.cancelBoxTitleRow}>
                  <View pointerEvents="none" style={styles.sectionHeadingIcon}><AlertTriangle size={18} color="#b91c1c" /></View>
                  <Text style={[[styles.cancelBoxTitle, styles.sectionHeadingWithIconText], { textAlign: 'center' }]} typographyRole="iconHeading">تأیید لغو سفارش</Text>
                </View>
                <Text style={styles.cancelBoxDesc} typographyRole="paragraph">
                  {cancelPreview || 'آیا از لغو این سفارش اطمینان دارید؟ در صورت لغو، هماهنگی‌های انجام شده با کارشناس متوقف خواهد شد.'}
                </Text>
                <TextInput
                  {...RTL_SINGLE_LINE_INPUT}
                  value={cancelReason}
                  onChangeText={setCancelReason}
                  placeholder="دلیل لغو (اختیاری)"
                  placeholderTextColor="#94a3b8"
                  style={styles.cancelInput}
                />
                <View style={styles.cancelActionsRow}>
                  <Pressable
                    disabled={isCancelling}
                    onPress={handleConfirmCancel}
                    style={styles.confirmCancelBtn}
                  >
                    <Text style={styles.confirmCancelText} typographyRole="preserve">
                      {isCancelling ? 'در حال لغو...' : pendingQuote ? 'تأیید و ثبت درخواست' : 'بله، سفارش لغو شود'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setShowCancelPrompt(false)}
                    style={styles.abortCancelBtn}
                  >
                    <Text style={styles.abortCancelText} typographyRole="preserve">انصراف</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {completionNeedsAnswer ? null : completionBox}
          </ScrollView>

          {/* Customer confirmation is independent of cancellation and completion. */}
          {order.startPrompt && order.startPromptEventId && order.status !== 'CANCEL_REQUESTED' ? (
            <View style={styles.startPromptBox}>
              <Text style={styles.startPromptTitle} typographyRole="heading">تأیید شروع کار</Text>
              <Text style={styles.startPromptDescription} typographyRole="paragraph">
                {order.startPrompt === 'confirm_report'
                  ? 'متخصص اعلام کرده کار را شروع کرده است. آیا این موضوع را تأیید می‌کنید؟'
                  : 'آیا متخصص کار سفارش شما را شروع کرده است؟'}
              </Text>
              <View style={styles.startPromptActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تأیید شروع کار"
                  disabled={isRespondingToStart}
                  onPress={() => void respondToStart('yes')}
                  style={styles.startPromptYes}
                >
                  <Text style={styles.startPromptYesText} typographyRole="preserve">{isRespondingToStart ? 'در حال ثبت...' : 'بله، شروع شده'}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="رد شروع کار"
                  disabled={isRespondingToStart}
                  onPress={() => void respondToStart('no')}
                  style={styles.startPromptNo}
                >
                  <Text style={styles.startPromptNoText} typographyRole="preserve">خیر، شروع نشده</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {extension && (extension.canRequest || pendingExtension) ? (
            <View style={styles.startPromptBox}>
              <Text style={styles.startPromptTitle} typographyRole="heading">یک ساعت اضافه</Text>
              <Text style={styles.startPromptDescription} typographyRole="paragraph">هزینهٔ تمدید: {formatStoredAmount(pendingExtension?.amount ?? extension.rate, order.quoteCurrencyUnit)}</Text>
              <Text style={styles.startPromptDescription} typographyRole="paragraph">جمع با تمدید: {formatStoredAmount(pendingExtension?.total ?? extension.total + extension.rate, order.quoteCurrencyUnit)}</Text>
              {extension.lastStatus === "approved" && !pendingExtension ? <Text style={styles.startPromptDescription} typographyRole="paragraph">متخصص تمدید قبلی را پذیرفت.</Text> : null}
              {extension.lastStatus === "denied" && !pendingExtension ? <Text style={styles.startPromptDescription} typographyRole="paragraph">متخصص تمدید قبلی را نپذیرفت.</Text> : null}
              {pendingExtension ? <Text style={styles.startPromptDescription} typographyRole="paragraph">در انتظار پاسخ متخصص</Text> : (
                <Pressable accessibilityRole="button" disabled={isRespondingToExtension} onPress={() => void requestExtension()} style={styles.completionPromptYes}>
                  <Text style={styles.startPromptYesText} typographyRole="preserve">درخواست یک ساعت اضافه</Text>
                </Pressable>
              )}
            </View>
          ) : null}
          {completionNeedsAnswer ? completionBox : null}
          {/* Footer Actions */}
          <View style={styles.footer}>
            {isCompleted && (
              <Pressable
                disabled={Boolean(order.ratings?.customerRating)}
                onPress={() => {
                  if (order.ratings?.customerRating) return;
                  onOpenRating(order.id);
                }}
                style={styles.footerRatingBtn}
              >
                <Star size={16} color="#fff" />
                <Text style={styles.footerRatingText} typographyRole="preserve">
                  {order.ratings?.customerRating ? 'امتیاز ثبت شده' : 'ثبت امتیاز برای متخصص'}
                </Text>
              </Pressable>
            )}

            {isCancellable && !showCancelPrompt && (
              <Pressable
                onPress={() => setShowCancelPrompt(true)}
                style={styles.footerCancelBtn}
              >
                <Text style={styles.footerCancelText} typographyRole="preserve">لغو این سفارش</Text>
              </Pressable>
            )}

            <Pressable onPress={handleCallSupport} style={styles.footerSupportBtn}>
              <Phone size={16} color={colors.tealDark} />
              <Text style={styles.footerSupportText} typographyRole="preserve">تماس با پشتیبانی</Text>
            </Pressable>
          </View>
        </View>
      </View>
      );
      }}
    </BottomSheetModal>
  );
};

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false };

const styles = StyleSheet.create({
  startPromptBox: { backgroundColor: '#ecfdf5', borderColor: '#99f6e4', borderWidth: 1, borderRadius: 14, padding: 14, marginHorizontal: 16, marginTop: 10
  },
  startPromptTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400', fontSize: 14, color: '#115e59', textAlign: 'center'
  },
  startPromptDescription: {
    ...type.regular,
    ...fa,
    fontWeight: '400', marginTop: 6, fontSize: 12, color: '#134e4a', textAlign: 'right', lineHeight: 21
  },
  startPromptActions: { flexDirection: 'row-reverse', gap: 8, marginTop: 12
  },
  startPromptYes: { flex: 1, backgroundColor: '#0f766e', borderRadius: 10, paddingVertical: 12, alignItems: 'center',
    minHeight: 44,
  },
  startPromptYesText: {
    ...type.bold,
    ...fa,
    fontWeight: '400', color: '#fff', fontSize: 12, textAlign: 'center', width: '100%'
  },
  startPromptNo: { flex: 1, borderWidth: 1, borderColor: '#b91c1c', borderRadius: 10, paddingVertical: 12, alignItems: 'center',
    minHeight: 44,
  },
  startPromptNoText: {
    ...type.bold,
    ...fa,
    fontWeight: '400', color: '#b91c1c', fontSize: 12, textAlign: 'center', width: '100%'
  },
  completionPromptActions: { gap: 8, marginTop: 12 },
  completionPromptYes: { alignSelf: 'stretch', backgroundColor: '#0f766e', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center',
    minHeight: 44,
  },
  completionPromptNo: { alignSelf: 'stretch', borderWidth: 1, borderColor: '#b91c1c', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center',
    minHeight: 44,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',

  },
  container: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
    height: '92%',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',

  },
  header: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',

  },
  headerTitleWrap: {
    alignItems: 'flex-end',

  },
  headerTopRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,

  },
  headerTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 17,
    color: '#0f172a',

    textAlign: 'center',
  },
  headerSubtitle: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,

    textAlign: 'center',
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 18,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',

  },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: 16, paddingVertical: 16 },
  serviceBox: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: '#B9DCD9',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,

  },
  serviceIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#B9DCD9',
    alignItems: 'center',
    justifyContent: 'center',

  },
  serviceTextWrap: {
    flex: 1,

  },
  serviceTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 15,
    color: colors.tealDark,
    textAlign: 'center',

  },
  serviceSubtitle: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: colors.teal,
    textAlign: 'right',
    marginTop: 2,

  },
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,

  },
  cardHeading: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 13,
    color: '#334155',
    textAlign: 'center',
    alignSelf: 'stretch',
    marginBottom: 10,

  },
  cardHeadingRow: {
    position: 'relative',
    marginBottom: 10,
  },
  sectionHeadingIcon: {
    position: 'absolute',
    right: 0,
    top: 2,
  },
  sectionHeadingWithIconText: {
    paddingHorizontal: 24,
    marginBottom: 0,
  },
  cleanerRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,

  },
  cleanerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',

  },
  cleanerInfo: {
    flex: 1,

  },
  cleanerName: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 14,
    color: '#0f172a',
    textAlign: 'right',

  },
  cleanerRatingRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,

  },
  cleanerRatingText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: '#b45309',

  },
  cleanerJobsText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 10,
    color: '#64748b',

  },
  infoRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f8fafc',

  },
  infoLabel: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#64748b',

  },
  infoValue: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#0f172a',
    flex: 1,
    textAlign: 'right',

  },
  invoiceLine: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,

  },
  invoiceLabel: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#64748b',

  },
  invoiceValue: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#0f172a',

  },
  discountRow: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 8,
    borderRadius: 8,
    marginVertical: 2,

  },
  discountLabel: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: '#047857',

  },
  discountValue: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#059669',

  },
  deferredHint: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: colors.tealDark,
    backgroundColor: colors.tealSoft,
    padding: 8,
    borderRadius: 8,
    textAlign: 'right',
    marginVertical: 4,

  },
  totalDivider: {
    height: 1,
    backgroundColor: '#cbd5e1',
    marginVertical: 8,

  },
  totalRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,

  },
  totalLabel: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 14,
    color: '#0f172a',

  },
  totalValue: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 16,
    color: '#059669',

  },
  paymentStatusBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 8,
    marginTop: 8,

  },
  paymentStatusText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: '#475569',

  },
  ratingStarsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    marginBottom: 8,

  },
  ratingScoreText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 13,
    color: '#d97706',
    marginRight: 8,

  },
  commentText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#334155',
    lineHeight: 20,
    textAlign: 'right',
    fontStyle: 'italic',
    marginBottom: 8,

  },
  tagsContainer: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 6,

  },
  tagBadge: {
    backgroundColor: colors.tealSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,

  },
  tagBadgeText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 10,
    color: colors.tealDark,

  },
  cancelBox: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,

  },
  cancelBoxTitleRow: {
    position: 'relative',
    marginBottom: 6,
  },
  cancelBoxTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 13,
    color: '#991b1b',
    textAlign: 'center',

  },
  cancelBoxDesc: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: '#7f1d1d',
    lineHeight: 18,
    textAlign: 'right',
    marginBottom: 10,

  },
  cancelInput: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#fca5a5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    textAlign: 'right',
    color: '#0f172a',
    marginBottom: 10,

    minHeight: 44,
  },
  cancelActionsRow: {
    flexDirection: 'row-reverse',
    gap: 8,

  },
  confirmCancelBtn: {
    flex: 1,
    backgroundColor: '#dc2626',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',

    minHeight: 44,
  },
  confirmCancelText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#fff',
    fontSize: 12,

  },
  abortCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',

    minHeight: 44,
  },
  abortCancelText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#475569',
    fontSize: 12,

  },
  footer: {
    flexDirection: 'row-reverse',
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 8,
    backgroundColor: '#fff',

  },
  footerRatingBtn: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#f59e0b',
    paddingVertical: 12,
    borderRadius: 12,

    minHeight: 44,
  },
  footerRatingText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#fff',
    fontSize: 12,

  },
  footerCancelBtn: {
    flex: 1,
    backgroundColor: '#fee2e2',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',

    minHeight: 44,
  },
  footerCancelText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#b91c1c',
    fontSize: 12,

  },
  footerSupportBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: '#B9DCD9',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,

    minHeight: 44,
  },
  footerSupportText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: colors.tealDark,
    fontSize: 12,

  }});
