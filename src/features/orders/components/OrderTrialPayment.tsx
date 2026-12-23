import Constants from 'expo-constants';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { apiFetch } from '../../../api/apiClient';
import { attachStoredAuthToken } from '../../../api/authToken';
import { CUSTOMER_TOKEN_KEY } from '../../../components/native/customerLoginStorage';
import { previewActive } from '../../../components/native/previewRuntime';
import { appStorage } from '../../../utils/storage';
import { formatStoredAmount } from '../services/money';
import { customerTrialPayment, taftanTrialPaymentAllowed, type TrialStart } from '../services/customerTrialPayment';
import { AppText as Text } from '../../../theme/AppText';

export function shouldShowOrderTrialPayment(orderId: string): boolean {
  return taftanTrialPaymentAllowed({
    orderId,
    configuredOrderId: process.env.EXPO_PUBLIC_PAKSHO_TRIAL_PAYMENT_ORDER_ID,
    flag: process.env.EXPO_PUBLIC_PAKSHO_TRIAL_CUSTOMER_PAYMENT,
    hasTrialKey: Boolean(process.env.EXPO_PUBLIC_PAKSHO_TRIAL_TOKEN),
    packageId: Constants.expoConfig?.android?.package,
    isPreview: previewActive(),
  });
}

const messages: Record<string, string> = {
  PENDING: 'رسید آزمایشی هنوز آماده نیست.',
  DECLINED: 'پرداخت در شبیه‌ساز رد شد. وجهی کسر نشد.',
  CANCELLED: 'پرداخت آزمایشی لغو شد. وجهی کسر نشد.',
  ORDER_NOT_READY: 'این سفارش برای آزمون پرداخت آماده نیست.',
  ORDER_CHANGED: 'مبلغ سفارش تغییر کرده است. آزمون را از اول شروع کنید.',
};
const generic = 'پرداخت آزمایشی در دسترس نیست. وجهی کسر نشد.';
const messageFor = (code: string) => Object.hasOwn(messages, code) ? messages[code] : generic;

export function OrderTrialPayment({ orderId }: { orderId: string }) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState<Extract<TrialStart, {ok: true}> | null>(null);
  const [receipt, setReceipt] = useState('');
  const [message, setMessage] = useState('');
  const enabled = shouldShowOrderTrialPayment(orderId);
  if (!enabled) return null;
  const amountText = started ? formatStoredAmount(started.amount, started.currency === 'toman' ? 'تومان' : 'ریال') : '';
  const proceed = async () => {
    if (running.current || receipt || !shouldShowOrderTrialPayment(orderId)) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    const service = customerTrialPayment({
      enabled: shouldShowOrderTrialPayment(orderId),
      send: async (route, init) => {
        await attachStoredAuthToken(appStorage, CUSTOMER_TOKEN_KEY);
        return apiFetch(route, init);
      },
    });
    try {
      if (!started) {
        const result = await service.start(orderId);
        if (result.ok) setStarted(result);
        else setMessage(messageFor(result.code));
      } else {
        const result = await service.verify(started.authority);
        if (!result.ok) {
          setMessage(messageFor(result.code));
          if (['DECLINED', 'CANCELLED', 'ORDER_CHANGED', 'PAYMENT_NOT_FOUND'].includes(result.code)) setStarted(null);
        } else if (result.amount !== started.amount || result.currency !== started.currency) {
          setStarted(null);
          setMessage(messages.ORDER_CHANGED);
        } else setReceipt(result.refId);
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return <View style={styles.panel}>
    <Text style={[styles.heading, styles.panelTitle]} typographyRole="heading">پرداخت آزمایشی تفتان</Text>
    <Text style={styles.text} typographyRole="paragraph">این آزمون به بانک وصل نیست و هیچ مبلغی کسر نمی‌شود.</Text>
    {started ? <Text style={styles.text} typographyRole="paragraph">مبلغ آزمایشی: {amountText}</Text> : null}
    {receipt ? <Text accessibilityLiveRegion="polite" style={styles.text} typographyRole="paragraph">رسید آزمایشی صادر شد: {receipt}</Text> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={styles.text} typographyRole="paragraph">{message}</Text> : null}
    {!receipt ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void proceed()} style={styles.button}>
      <Text style={styles.heading} typographyRole="preserve">{busy ? 'در حال بررسی…' : started ? 'دریافت رسید آزمایشی' : 'شروع پرداخت آزمایشی'}</Text>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  panel: { padding: 12, marginTop: 12, borderWidth: 1, borderColor: '#B9CFCC', borderRadius: 10, gap: 7, backgroundColor: '#F3FAF9' },
  heading: { color: '#124B46', fontWeight: '700', textAlign: 'center' },
  panelTitle: { textAlign: 'center' },
  text: { color: '#234744', textAlign: 'right' },
  button: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: '#DDEFEA', borderRadius: 8 },
});
