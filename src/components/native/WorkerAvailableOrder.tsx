import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, shadowSm, type } from '../../theme/customerHome';
import { toPersianDigits } from '../../utils/jalaliDateOptions';
import { formatStoredAmount } from '../../features/orders/services/money';
import { workerTierBadge } from './workerTier';
import { workerPriceLine } from './workerHomeModel';
import { canAcceptWorkerOrder, workerStatusLabel } from './workerOrderStatus';
import type { NativeOrder } from './workerOrderMapper';
import { AppText as Text } from '../../theme/AppText';

function availableOrderText(order: NativeOrder) {
  const formatAmount = (amount: number) => formatStoredAmount(amount, order.currencyUnit);
  const minimum = order.minimumBaseAmount;
  return {
    minimum: order.priceStatus?.status === 'hourly_pending' && typeof minimum === 'number' && Number.isSafeInteger(minimum) && minimum > 0
      ? 'حداقل دستمزد پایه: ' + formatAmount(minimum)
      : null,
    service: order.serviceTitle,
    district: order.district || 'محدوده نامشخص',
    time: toPersianDigits(`${order.date} | ${order.timeSlot}`),
    price: workerPriceLine(order.serviceId, order.rawPrice, formatAmount, order.priceStatus),
  };
}

export function WorkerAvailableOrderCard({ order, onOpen }: {
  order: NativeOrder;
  onOpen: (id: string) => void;
}) {
  const text = availableOrderText(order);
  const tier = workerTierBadge(order.publicTierBadge?.tier);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[text.service, text.district, text.time, order.publicTierBadge?.label, text.minimum, text.price].filter(Boolean).join('، ')}
      accessibilityHint="نمایش جزئیات سفارش"
      onPress={() => onOpen(order.id)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.summaryRow}>
        <Text style={styles.summaryTitle} numberOfLines={1} typographyRole="heading">{text.service}</Text>
        <Text style={styles.summaryDistrict} numberOfLines={1} typographyRole="preserve">{text.district}</Text>
      </View>
      <Text style={styles.summaryTime} numberOfLines={1} typographyRole="preserve">{text.time}</Text>
      {tier ? <Text style={[styles.summaryTier, { backgroundColor: tier.background, color: tier.color, borderColor: tier.border, borderWidth: tier.borderWidth }]} typographyRole="preserve">سطح مشتری: {tier.label}</Text> : null}
      {text.minimum ? <Text style={styles.summaryPrice} typographyRole="preserve">{text.minimum}</Text> : null}
      <Text style={styles.summaryPrice} numberOfLines={1} ellipsizeMode="tail" typographyRole="preserve">{text.price}</Text>
    </Pressable>
  );
}

export function WorkerAvailableOrderDetails({ order, busy, loading, notice, onBack, onAccept, onDecline }: {
  order: NativeOrder | undefined;
  busy: boolean;
  loading: boolean;
  notice?: ReactNode;
  onBack: () => void;
  onAccept: (order: NativeOrder) => void;
  onDecline?: (order: NativeOrder) => void;
}) {
  const text = order ? availableOrderText(order) : null;
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="بازگشت به سفارش‌های جدید" onPress={onBack} style={styles.back}>
          <Text style={styles.backText} typographyRole="preserve">بازگشت</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.heading} typographyRole="heading">جزئیات سفارش</Text>
      </View>
      {notice}
      <ScrollView contentContainerStyle={styles.detailContent} showsVerticalScrollIndicator={false}>
        {loading ? <ActivityIndicator color={colors.teal} /> : null}
        {order && text ? (
          <View style={styles.detailCard}>
            <Text style={styles.title} typographyRole="heading">{text.service}</Text>
            {order.publicTierBadge ? <Text style={styles.meta} typographyRole="preserve">سطح مشتری: {order.publicTierBadge.label}</Text> : null}
            {order.publicTierBadge?.summary ? <Text style={styles.note} typographyRole="paragraph">{order.publicTierBadge.summary}</Text> : null}
            {order.badge ? <Text style={styles.meta} typographyRole="preserve">{order.badge}</Text> : null}
            <Text style={styles.meta} typographyRole="preserve">محله: {text.district}</Text>
            <Text style={styles.meta} typographyRole="preserve">{text.time}</Text>
            {text.minimum ? <Text style={styles.price} typographyRole="preserve">{text.minimum}</Text> : null}
            <Text style={styles.price} typographyRole="preserve">{text.price}</Text>
            {order.detailsNote ? <Text style={styles.meta} typographyRole="paragraph">{toPersianDigits(order.detailsNote)}</Text> : null}
            <Text style={styles.note} typographyRole="paragraph">آدرس دقیق و تماس پس از پذیرش نمایش داده می‌شود.</Text>
            {order.directRequest ? <Text style={styles.note} typographyRole="paragraph">این درخواست طلایی فقط برای شماست. اگر نپذیرید، برای دیگران باز نمی‌شود.</Text> : null}
            {canAcceptWorkerOrder(order.status) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="پذیرش سفارش"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => onAccept(order)}
                style={[styles.acceptButton, busy && styles.disabled]}
              >
                <Text style={styles.acceptText} typographyRole="preserve">{busy ? 'در حال پذیرش...' : 'پذیرش سفارش'}</Text>
              </Pressable>
            ) : <Text style={styles.meta} typographyRole="preserve">{workerStatusLabel(order.status)}</Text>}
            {order.directRequest && canAcceptWorkerOrder(order.status) && onDecline ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="رد درخواست طلایی"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => onDecline(order)}
                style={[styles.declineButton, busy && styles.disabled]}
              >
                <Text style={styles.declineText} typographyRole="preserve">نمی‌پذیرم</Text>
              </Pressable>
            ) : null}
          </View>
        ) : <Text style={styles.meta} typographyRole="paragraph">این سفارش دیگر در فهرست سفارش‌های جدید نیست. به فهرست برگردید.</Text>}
      </ScrollView>
    </View>
  );
}

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false, textAlign: 'right' as const };
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, gap: 4, ...shadowSm },
  pressed: { backgroundColor: colors.tealSoft },
  summaryRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  summaryTitle: { ...type.bold, ...fa, flex: 3, fontSize: 14, lineHeight: 20, color: colors.text , textAlign: 'center'},
  summaryDistrict: { ...type.regular, ...fa, flex: 2, fontSize: 12, lineHeight: 20, color: colors.muted },
  summaryTier: { ...type.semibold, ...fa, alignSelf: 'flex-end', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, fontSize: 12 },
  summaryTime: { ...type.regular, ...fa, fontSize: 12, lineHeight: 18, color: colors.muted },
  summaryPrice: { ...type.medium, ...fa, fontSize: 12, lineHeight: 18, color: colors.teal },
  header: { minHeight: 60, justifyContent: 'center', paddingHorizontal: 80, paddingVertical: 8 },
  back: { position: 'absolute', right: 16, top: 8, bottom: 8, minWidth: 48, maxWidth: 64, justifyContent: 'center' },
  backText: { ...type.semibold, ...fa, fontSize: 14, color: colors.teal },
  heading: { ...type.bold, ...fa, fontSize: 17, lineHeight: 26, color: colors.text, textAlign: 'center' },
  detailContent: { padding: 16, paddingBottom: 32, gap: 12 },
  detailCard: { backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 14, ...shadowSm },
  title: { ...type.bold, ...fa, fontSize: 17, lineHeight: 26, color: colors.text, textAlign: 'center' },
  meta: { ...type.regular, ...fa, fontSize: 14, lineHeight: 24, color: colors.text },
  price: { ...type.bold, ...fa, fontSize: 14, lineHeight: 24, color: colors.teal },
  note: { ...type.regular, ...fa, fontSize: 12, lineHeight: 22, color: colors.muted },
  acceptButton: { alignSelf: 'center', maxWidth: '100%', minHeight: 48, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  acceptText: { ...type.bold, ...fa, fontSize: 14, color: colors.white, textAlign: 'center' },
  declineButton: { minHeight: 48, padding: 12, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  declineText: { ...type.bold, ...fa, fontSize: 14, color: colors.text },
  disabled: { opacity: 0.6 },
});
