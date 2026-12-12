import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { colors, type } from '../../theme/customerHome';
import { previewActive } from './previewRuntime';
import { WORKER_BANK_FUTURE_NOTE } from '../../features/worker/services/workerFinanceCopy';
import { bankDigits, loadBankDetails, normalizeSheba, requestBankOtp, saveBankDetails, saveBankPin, validBankPin, validBankSheba, type BankResult, type BankOtpPurpose } from './workerBankDetails';
import { AppText as Text } from '../../theme/AppText';

export function WorkerBankDetailsScreen({ onBack, onLogout }: { onBack: () => void; onLogout: () => void }) {
  const [bank, setBank] = useState<Extract<BankResult, { ok: true }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [bankSheba, setBankSheba] = useState('');
  const [pin, setPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [repeatPin, setRepeatPin] = useState('');
  const [bankOtp, setBankOtp] = useState('');
  const [pinOtp, setPinOtp] = useState('');
  const request = useRef<AbortController | null>(null);
  const preview = previewActive();

  const clearSecrets = () => { setPin(''); setCurrentPin(''); setNewPin(''); setRepeatPin(''); setBankOtp(''); setPinOtp(''); };
  const load = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setMessage(''); setError(false);
    const result = await loadBankDetails(controller.signal);
    if (request.current !== controller || controller.signal.aborted) return;
    request.current = null; setBusy(false);
    if (result.ok) { setBank(result); setSessionExpired(false); }
    else { setBank(null); setMessage(result.message); setError(true); setSessionExpired(!!result.sessionExpired); }
  }, []);
  useEffect(() => {
    void load();
    return () => { request.current?.abort(); request.current = null; };
  }, [load]);

  const locked = !!bank?.bankDetails.lockedUntil && Date.parse(bank.bankDetails.lockedUntil) > Date.now();
  const enabled = !!bank && !busy && !preview && !sessionExpired && !locked;
  const runSave = async (kind: 'bank' | 'pin') => {
    if (!enabled || !bank || request.current) return;
    if (kind === 'pin' && newPin !== repeatPin) { setMessage('تکرار رمز با رمز تازه یکسان نیست.'); setError(true); return; }
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setMessage(''); setError(false);
    const expectedVersion = bank.bankDetails.version;
    const result = kind === 'bank'
      ? await saveBankDetails({ bankSheba: normalizeSheba(bankSheba), pin, expectedVersion, ...(bank.otpRequired ? { otp: bankOtp } : {}) }, controller.signal)
      : await saveBankPin({ newPin, expectedVersion, ...(bank.bankDetails.hasPin ? { currentPin } : {}), ...(bank.otpRequired ? { otp: pinOtp } : {}) }, controller.signal);
    if (request.current !== controller || controller.signal.aborted) return;
    clearSecrets(); request.current = null; setBusy(false);
    if (result.ok) { setBank(result); if (kind === 'bank') setBankSheba(''); setSessionExpired(!!result.reauthenticationRequired); setMessage(result.reauthenticationRequired ? 'رمز تغییر کرد و نشست‌ها بسته شدند؛ دوباره وارد حساب شوید.' : kind === 'bank' ? 'شماره شبا ذخیره شد.' : 'رمز تغییر شبا ذخیره شد.'); }
    else { setMessage(result.message); setError(true); setSessionExpired(!!result.sessionExpired); if (result.lockedUntil) setBank(current => current ? { ...current, bankDetails: { ...current.bankDetails, lockedUntil: result.lockedUntil! } } : current); }
  };
  const sendOtp = async (purpose: BankOtpPurpose) => {
    if (!enabled || request.current) return;
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage('');
    const result = await requestBankOtp(purpose, controller.signal);
    if (request.current !== controller || controller.signal.aborted) return;
    request.current = null; setBusy(false); setMessage(result.message); setError(!result.ok);
  };
  const button = (label: string, onPress: () => void, disabled: boolean) => <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.disabled]}><Text style={styles.buttonText} typographyRole="preserve">{label}</Text></Pressable>;
  const secretInput = (label: string, value: string, update: (value: string) => void, maxLength = 6) => (
    <View style={styles.field}>
      <Text style={styles.fieldLabel} typographyRole="heading">{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={value => update(bankDigits(value))} editable={enabled} keyboardType="number-pad" secureTextEntry autoCorrect={false} maxLength={maxLength} style={styles.input} />
    </View>
  );

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={onBack}><Text style={styles.link} typographyRole="preserve">بازگشت به حساب متخصص</Text></Pressable>
      <Text style={styles.title} typographyRole="heading">شبا و رمز تغییر شبا</Text>
      <Text style={styles.description} typographyRole="paragraph">{WORKER_BANK_FUTURE_NOTE}</Text>
      {preview ? <Text style={styles.description} typographyRole="paragraph">مشاهده و ذخیره اطلاعات بانکی واقعی در پیش‌نمایش غیرفعال است.</Text> : <>
        {busy && <ActivityIndicator accessibilityLabel="در حال ارتباط با سرور" color={colors.teal} />}
        {!!message && <Text accessibilityLiveRegion="polite" style={[styles.description, error && styles.error]} typographyRole="paragraph">{message}</Text>}
        {button('بازخوانی اطلاعات بانکی', () => void load(), busy)}
        {sessionExpired && <>{button('خروج و ورود دوباره', onLogout, busy)}<Text style={styles.error} typographyRole="paragraph">برای ادامه از حساب خارج شوید و دوباره وارد شوید.</Text></>}
        {bank && <>
          <View style={styles.card}>
            <Text style={styles.heading} typographyRole="heading">شبای ثبت‌شده</Text>
            <Text selectable style={styles.mask} typographyRole="preserve">{bank.bankDetails.bankShebaMasked || 'شبای قابل نمایش ثبت نشده است.'}</Text>
            {locked && <Text style={styles.error} typographyRole="paragraph">تغییرات تا ساعت {new Date(bank.bankDetails.lockedUntil!).toLocaleTimeString('fa-IR')} قفل است. پس از این زمان بازخوانی کنید.</Text>}
          </View>
          <View style={styles.card}>
            <Text style={styles.heading} typographyRole="heading">{bank.bankDetails.hasPin ? 'تغییر رمز' : 'تعیین رمز اولیه'}</Text>
            {bank.bankDetails.pinTemporary && <Text style={styles.description} typographyRole="paragraph">رمز موقت را در «رمز فعلی» وارد و رمز شخصی تازه تعیین کنید. تا این تغییر، ویرایش شبا غیرفعال است. اعتبار رمز موقت تا ساعت {new Date(bank.bankDetails.temporaryExpiresAt!).toLocaleTimeString('fa-IR')} است.</Text>}
            <Text style={styles.description} typographyRole="paragraph">رمز شش‌رقمی مخصوص تغییر شباست. پس از پنج تلاش اشتباه، تغییرات برای پانزده دقیقه قفل می‌شود.</Text>
            {bank.bankDetails.hasPin && secretInput('رمز فعلی', currentPin, setCurrentPin)}
            {secretInput('رمز شش‌رقمی جدید', newPin, setNewPin)}
            {secretInput('تکرار رمز جدید', repeatPin, setRepeatPin)}
            {bank.otpRequired && <>{button('ارسال کد تأیید تغییر رمز', () => void sendOtp('bank-pin'), !enabled)}{secretInput('کد پیامکی تغییر رمز', pinOtp, setPinOtp, 4)}</>}
            {button('ذخیره رمز', () => void runSave('pin'), !enabled || !validBankPin(newPin) || newPin !== repeatPin || (bank.bankDetails.hasPin && !validBankPin(currentPin)) || (bank.otpRequired && !/^\d{4}$/.test(pinOtp)))}
            <Text style={styles.description} typographyRole="paragraph">رمز را فراموش کرده‌اید؟ با پشتیبانی تماس بگیرید. بازنشانی فقط پس از تطبیق مدارک هویتی توسط مدیر و ثبت دلیل انجام می‌شود؛ پیامک به‌تنهایی رمز را بازنشانی نمی‌کند.</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.heading} typographyRole="heading">تغییر شماره شبا</Text>
            {!bank.bankDetails.hasPin && <Text style={styles.description} typographyRole="paragraph">ابتدا رمز تغییر شبا را تعیین کنید.</Text>}
            <View style={styles.field}>
              <Text style={styles.fieldLabel} typographyRole="heading">شماره شبای جدید</Text>
              <TextInput accessibilityLabel="شماره شبای جدید" placeholder="IR و ۲۴ رقم" placeholderTextColor={colors.muted} value={bankSheba} onChangeText={value => setBankSheba(normalizeSheba(value))} editable={enabled && bank.bankDetails.hasPin} autoCapitalize="characters" autoCorrect={false} maxLength={26} style={[styles.input, styles.shebaInput]} />
            </View>
            {secretInput('رمز تغییر شبا', pin, setPin)}
            {bank.otpRequired && <>{button('ارسال کد تأیید تغییر شبا', () => void sendOtp('bank-details'), !enabled || !bank.bankDetails.hasPin)}{secretInput('کد پیامکی تغییر شبا', bankOtp, setBankOtp, 4)}</>}
            {button('ذخیره شبا', () => void runSave('bank'), !enabled || !!bank.bankDetails.pinTemporary || !bank.bankDetails.hasPin || !validBankSheba(normalizeSheba(bankSheba)) || !validBankPin(pin) || (bank.otpRequired && !/^\d{4}$/.test(bankOtp)))}
          </View>
        </>}
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: 20, gap: 16 },
  link: { ...type.medium, color: colors.teal, textAlign: 'right' },
  title: { ...type.bold, color: colors.text, fontSize: 22, textAlign: 'center' },
  heading: { ...type.bold, color: colors.text, fontSize: 18, textAlign: 'center' },
  description: { ...type.regular, color: colors.muted, textAlign: 'right', lineHeight: 24 },
  card: { backgroundColor: colors.white, borderRadius: 16, padding: 20, gap: 14 },
  field: { gap: 6 },
  fieldLabel: { ...type.semibold, color: colors.text, textAlign: 'center' },
  input: { ...type.regular, borderWidth: 1, borderColor: colors.muted, borderRadius: 10, padding: 12, color: colors.text, textAlign: 'right' },
  shebaInput: { textAlign: 'left', writingDirection: 'ltr' },
  mask: { ...type.regular, color: colors.text, textAlign: 'center' },
  button: { padding: 12, borderRadius: 10, backgroundColor: colors.teal, alignItems: 'center' },
  buttonText: { ...type.bold, color: colors.white }, disabled: { opacity: 0.45 }, error: { color: '#b91c1c' },
});
