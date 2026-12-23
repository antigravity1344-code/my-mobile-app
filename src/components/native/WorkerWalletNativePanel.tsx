import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { displayCurrencyUnit, formatStoredAmount } from '../../features/orders/services/money';
import { loadWorkerWallet, type WorkerWallet } from '../../features/worker/services/workerFinance';
import { previewActive } from './previewRuntime';
import { WORKER_MANUAL_TOPUP_HELP, WORKER_ONLINE_TOPUP_HELP, WORKER_ONLINE_TOPUP_LABEL, WORKER_WALLET_EXPLANATION } from '../../features/worker/services/workerFinanceCopy';
import { colors } from '../../theme';
import { AppText as Text } from '../../theme/AppText';

export const WorkerWalletNativePanel: React.FC = () => {
  const [wallet, setWallet] = useState<WorkerWallet | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (previewActive()) { setWallet(null); setError('کیف پول واقعی در پیش‌نمایش در دسترس نیست.'); return; }
    setLoading(true); setError(null); setWallet(null);
    const result = await loadWorkerWallet();
    if (result.success) setWallet(result.value);
    else setError(result.message);
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  const onTopUp = () => {
    if (previewActive()) { setNotice('شارژ واقعی در پیش‌نمایش انجام نمی‌شود.'); return; }
    setNotice(wallet?.topUpAvailable ? 'پرداخت باید در درگاه تأیید شود؛ این دکمه موجودی را زیاد نمی‌کند.' : 'درگاه پرداخت هنوز متصل نیست.');
  };

  return <View style={styles.container}>
    <Text style={styles.title} typographyRole="heading">کیف پول متخصص</Text>
    <Text style={styles.note} typographyRole="paragraph">{WORKER_WALLET_EXPLANATION}</Text>
    <Text style={styles.note} typographyRole="paragraph">{WORKER_MANUAL_TOPUP_HELP}</Text>
    <Pressable onPress={onTopUp} disabled style={styles.disabledButton} accessibilityRole="button" accessibilityState={{ disabled: true }}><Text style={styles.disabledText} typographyRole="preserve">{WORKER_ONLINE_TOPUP_LABEL}</Text></Pressable>
    <Text style={styles.note} typographyRole="paragraph">{WORKER_ONLINE_TOPUP_HELP}</Text>
    {notice ? <Text accessibilityRole="alert" style={styles.notice} typographyRole="paragraph">{notice}</Text> : null}
    <Pressable onPress={() => void refresh()} disabled={loading} style={styles.refresh} accessibilityRole="button"><Text style={styles.refreshText} typographyRole="preserve">{loading ? 'در حال بارگیری…' : 'بازخوانی کیف پول'}</Text></Pressable>
    {loading ? <ActivityIndicator accessibilityLabel="در حال بارگیری کیف پول" /> : null}
    {error ? <View><Text accessibilityRole="alert" style={styles.error} typographyRole="paragraph">{error}</Text><Pressable onPress={() => void refresh()} disabled={loading} style={styles.refresh}><Text style={styles.refreshText} typographyRole="preserve">تلاش دوباره</Text></Pressable></View> : null}
    {wallet ? <>
      <Text style={styles.section} typographyRole="heading">مانده‌ها</Text>
      {wallet.balances.length ? wallet.balances.map((item, index) => <View key={`${item.currencyUnit}-${index}`} style={styles.row}><Text style={styles.amount} typographyRole="preserve">{formatStoredAmount(item.balance, item.currencyUnit)}</Text><Text style={styles.label} typographyRole="preserve">{displayCurrencyUnit(item.currencyUnit)}</Text></View>) : <Text style={styles.note} typographyRole="paragraph">مانده‌ای ثبت نشده است.</Text>}
      <Text style={styles.section} typographyRole="heading">گردش کیف پول</Text>
      {wallet.transactions.length ? wallet.transactions.map(item => <View key={item.id} style={styles.transaction}>
        <View style={styles.row}><Text style={styles.amount} typographyRole="preserve">{formatStoredAmount(item.amount, item.currencyUnit)}</Text><Text style={styles.label} typographyRole="preserve">{item.type === 'COMMISSION' ? 'کمیسیون' : 'شارژ'}{item.orderId ? ` · سفارش ${item.orderId}` : ''}</Text></View>
        <Text style={styles.meta} typographyRole="preserve">{new Date(item.createdAt).toLocaleString('fa-IR')}</Text>
        {item.grossAmount !== null ? <Text style={styles.meta} typographyRole="preserve">مبلغ کار: {formatStoredAmount(item.grossAmount, item.currencyUnit)}</Text> : null}
        {item.commissionBaseAmount !== null ? <Text style={styles.meta} typographyRole="preserve">دستمزد مشمول کمیسیون: {formatStoredAmount(item.commissionBaseAmount, item.currencyUnit)}</Text> : null}
        {item.grossAmount !== null && item.commissionBaseAmount !== null && item.grossAmount > item.commissionBaseAmount ? <Text style={styles.meta} typographyRole="preserve">هزینه ابزار (بدون کمیسیون): {formatStoredAmount(item.grossAmount - item.commissionBaseAmount, item.currencyUnit)}</Text> : null}
        {item.commissionAmount !== null ? <Text style={styles.meta} typographyRole="preserve">کمیسیون: {formatStoredAmount(item.commissionAmount, item.currencyUnit)}</Text> : null}
        {item.netAmount !== null ? <Text style={styles.meta} typographyRole="preserve">دریافتی نهایی متخصص: {formatStoredAmount(item.netAmount, item.currencyUnit)}</Text> : null}
        {item.ratePercent !== null ? <Text style={styles.meta} typographyRole="preserve">درصد کمیسیون: {item.ratePercent}٪</Text> : null}
      </View>) : <Text style={styles.note} typographyRole="paragraph">تراکنشی ثبت نشده است.</Text>}
      {!wallet.canAcceptNewOrders ? <Text accessibilityRole="alert" style={styles.negative} typographyRole="paragraph">به‌دلیل مانده منفی، فعلاً امکان پذیرش سفارش جدید ندارید.</Text> : null}
    </> : null}
  </View>;
};

const styles = StyleSheet.create({ container: { padding: 16, gap: 10 }, title: { fontSize: 20, fontWeight: '700', textAlign: 'center', color: '#0f172a' }, note: { textAlign: 'right', color: '#475569', lineHeight: 22 }, disabledButton: { padding: 12, borderRadius: 10, backgroundColor: '#cbd5e1', alignItems: 'center' }, disabledText: { color: '#475569', fontWeight: '700' }, refresh: { padding: 10, alignItems: 'center' }, refreshText: { color: colors.tealDark, fontWeight: '700' }, error: { color: '#b91c1c', textAlign: 'right' }, notice: { color: '#92400e', textAlign: 'right' }, section: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 10, color: '#0f172a' }, row: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 12 }, amount: { color: '#0f172a', fontWeight: '700' }, label: { color: '#334155', textAlign: 'right', flexShrink: 1 }, transaction: { padding: 12, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, gap: 5 }, meta: { textAlign: 'right', color: '#64748b', fontSize: 12 }, negative: { color: '#b91c1c', backgroundColor: '#fee2e2', padding: 10, borderRadius: 8, textAlign: 'right' } });
