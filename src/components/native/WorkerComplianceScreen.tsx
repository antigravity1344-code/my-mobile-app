import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { CheckCircle2, Clock, FileText, ShieldCheck, Upload } from 'lucide-react-native';
import { apiFetch } from '../../api/apiClient';
import { prepareIdDocumentFromBase64, type PreparedIdDoc } from '../../features/worker/prepareIdDocument';
import { colors, type } from '../../theme';
import { ui } from '../../theme';
import { AppText as Text } from '../../theme/AppText';

type Guarantee = {
  id: string; method: 'PAPER' | 'ELECTRONIC'; status: string; amount: number; currencyUnit: string;
  deliveryMethod: 'POST' | 'IN_PERSON' | null; trackingCode: string | null;
  electronicProvider: string | null; electronicReference: string | null; reviewNote: string | null;
  receiptNumber: string | null; submittedAt: string; updatedAt: string;
};
type Compliance = {
  agreement: { version: number; content: string; contentHash: string; guaranteeAmount: number; currencyUnit: string;
    publishedAt: string; accepted: boolean; acceptedAt: string | null } | null;
  agreementAvailable: boolean; agreementAccepted: boolean; agreementMatchesSettings: boolean;
  settings: { guaranteeAmount: number | null; currencyUnit: string; configured: boolean };
  guarantee: Guarantee | null; guaranteeApproved: boolean; eligible: boolean;
};

type Props = { onReady: () => void; onLogout: () => void };

const STATUS_TEXT: Record<string, string> = {
  PENDING_REVIEW: 'تصویر سفته برای بررسی اولیه ارسال شده است.',
  PRELIMINARY_APPROVED: 'تصویر اولیه تأیید شده است؛ اصل سفته باید تحویل شود.',
  IN_TRANSIT: 'کد رهگیری ثبت شده و اصل سفته در مسیر دریافت است.',
  PENDING_VERIFICATION: 'اطلاعات سفته الکترونیکی در انتظار بررسی دستی در مرجع رسمی است.',
  ORIGINAL_RECEIVED: 'اصل سفته دریافت و ثبت شده است.',
  VERIFIED: 'سفته الکترونیکی در مرجع رسمی بررسی و تأیید شده است.',
  REJECTED: 'درخواست ضمانت تأیید نشده است. توضیح مدیریت را بخوانید و دوباره ثبت کنید.',
  RETURNED: 'ضمانت قبلی مسترد یا آزاد شده است؛ برای شروع همکاری جدید، ضمانت تازه لازم است.',
};

export const WorkerComplianceScreen: React.FC<Props> = ({ onReady, onLogout }) => {
  const [compliance, setCompliance] = useState<Compliance | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [acceptedCheck, setAcceptedCheck] = useState(false);
  const [method, setMethod] = useState<'PAPER' | 'ELECTRONIC'>('PAPER');
  const [deliveryMethod, setDeliveryMethod] = useState<'POST' | 'IN_PERSON'>('POST');
  const [paperImage, setPaperImage] = useState<PreparedIdDoc | null>(null);
  const [trackingCode, setTrackingCode] = useState('');
  const [provider, setProvider] = useState('');
  const [electronicReference, setElectronicReference] = useState('');

  const loadCompliance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiFetch('/workers/me/compliance');
      if (!result.success || !result.compliance) throw new Error(result.message || 'دریافت وضعیت قرارداد و ضمانت انجام نشد.');
      const next = result.compliance as Compliance;
      setCompliance(next);
      if (next.eligible) onReady();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, [onReady]);

  useEffect(() => { void loadCompliance(); }, [loadCompliance]);

  const acceptAgreement = async () => {
    if (!compliance?.agreement || !acceptedCheck || busy) return;
    setBusy(true); setError('');
    try {
      const result = await apiFetch('/workers/me/agreement-acceptance', {
        method: 'POST',
        body: JSON.stringify({ version: compliance.agreement.version, contentHash: compliance.agreement.contentHash, accepted: true }),
      });
      if (!result.success) throw new Error(result.message || 'ثبت پذیرش قرارداد انجام نشد.');
      setAcceptedCheck(false);
      await loadCompliance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت پذیرش قرارداد انجام نشد.');
    } finally { setBusy(false); }
  };

  const shareAgreement = async () => {
    if (!compliance?.agreement) return;
    try {
      await Share.share({ title: 'قرارداد همکاری پاک‌شو - نسخه ' + compliance.agreement.version, message: compliance.agreement.content });
    } catch { setError('اشتراک‌گذاری متن قرارداد انجام نشد.'); }
  };

  const pickPaperImage = async () => {
    setError('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(permission.canAskAgain === false
        ? 'دسترسی گالری را از تنظیمات گوشی برای اپ متخصص فعال کنید.'
        : 'برای انتخاب تصویر سفته، اجازه دسترسی به گالری لازم است.');
      return;
    }
    let result: ImagePicker.ImagePickerResult;
    try { result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, base64: true }); }
    catch { setError('باز کردن گالری ممکن نشد.'); return; }
    if (result.canceled || !result.assets[0]) return;
    const prepared = prepareIdDocumentFromBase64(result.assets[0].base64 || '');
    if (!prepared.ok) { setPaperImage(null); setError(prepared.message); return; }
    setPaperImage(prepared.doc);
  };

  const submitPaper = async () => {
    if (!paperImage || busy) return;
    setBusy(true); setError('');
    try {
      const result = await apiFetch('/workers/me/guarantees/paper', {
        method: 'POST',
        body: JSON.stringify({ document: paperImage, deliveryMethod, trackingCode: deliveryMethod === 'POST' ? trackingCode.trim() : '' }),
      });
      if (!result.success) throw new Error(result.message || 'ثبت تصویر سفته انجام نشد.');
      setPaperImage(null); setTrackingCode('');
      await loadCompliance();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'ثبت تصویر سفته انجام نشد.'); }
    finally { setBusy(false); }
  };

  const submitElectronic = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await apiFetch('/workers/me/guarantees/electronic', {
        method: 'POST', body: JSON.stringify({ provider: provider.trim(), referenceId: electronicReference.trim() }),
      });
      if (!result.success) throw new Error(result.message || 'ثبت اطلاعات سفته الکترونیکی انجام نشد.');
      await loadCompliance();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'ثبت اطلاعات سفته الکترونیکی انجام نشد.'); }
    finally { setBusy(false); }
  };

  const submitTracking = async () => {
    if (!compliance?.guarantee || busy) return;
    setBusy(true); setError('');
    try {
      const result = await apiFetch('/workers/me/guarantees/tracking', {
        method: 'PUT',
        body: JSON.stringify({ trackingCode: trackingCode.trim(), expectedUpdatedAt: compliance.guarantee.updatedAt }),
      });
      if (!result.success) throw new Error(result.message || 'ثبت کد رهگیری انجام نشد.');
      setTrackingCode('');
      await loadCompliance();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'ثبت کد رهگیری انجام نشد.'); }
    finally { setBusy(false); }
  };

  const button = (label: string, action: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" onPress={action} disabled={disabled || busy} style={[styles.button, (disabled || busy) && styles.buttonDisabled]}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText} typographyRole="preserve">{label}</Text>}
    </Pressable>
  );
  const choice = (label: string, selected: boolean, action: () => void) => (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={action} style={[styles.choice, selected && styles.choiceSelected]}>
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]} typographyRole="preserve">{label}</Text>
    </Pressable>
  );

  if (loading && !compliance) {
    return <View style={styles.loading}><ActivityIndicator size="large" color={colors.teal} /><Text style={styles.body} typographyRole="paragraph">در حال دریافت وضعیت قرارداد و ضمانت…</Text></View>;
  }

  const agreement = compliance?.agreement;
  const guarantee = compliance?.guarantee;
  const canSubmitGuarantee = !!compliance?.agreementAccepted && !!compliance.settings.configured && !(
    guarantee && ['PENDING_REVIEW', 'PRELIMINARY_APPROVED', 'IN_TRANSIT', 'PENDING_VERIFICATION', 'ORIGINAL_RECEIVED', 'VERIFIED'].includes(guarantee.status)
  );
  const needsTracking = guarantee?.method === 'PAPER' && guarantee.deliveryMethod === 'POST'
    && (guarantee.status === 'PRELIMINARY_APPROVED' || (guarantee.status === 'IN_TRANSIT' && !guarantee.trackingCode));
  const needsOriginal = guarantee?.method === 'PAPER' && guarantee.deliveryMethod === 'IN_PERSON'
    && guarantee.status === 'PRELIMINARY_APPROVED';

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable onPress={onLogout} style={styles.logout}><Text style={styles.logoutText} typographyRole="preserve">خروج از حساب</Text></Pressable>
        <View style={styles.card}>
          <View style={styles.heading}>
            <ShieldCheck size={25} color={colors.teal} />
            <Text style={[[styles.title, { flex: 1 }], { textAlign: 'auto' }]} typographyRole="iconHeading">تکمیل قرارداد و ضمانت همکاری</Text>
          </View>
          <Text style={styles.body} typographyRole="paragraph">مدارک هویتی شما تأیید شده است. برای فعال شدن دریافت سفارش، قرارداد جاری را بپذیرید و ضمانت را طبق یکی از روش‌های زیر تکمیل کنید.</Text>

          {!agreement ? (
            <View style={styles.notice}>
              <Clock size={20} color={colors.amberText} />
              <Text style={styles.noticeText} typographyRole="paragraph">قرارداد همکاری هنوز توسط مدیریت تکمیل و منتشر نشده است. پس از انتشار، همین صفحه را بازخوانی کنید.</Text>
            </View>
          ) : !compliance?.agreementMatchesSettings ? (
            <View style={styles.notice}><Clock size={20} color={colors.amberText} /><Text style={styles.noticeText} typographyRole="paragraph">مبلغ ضمانت تغییر کرده است. مدیریت باید نسخه جدید قرارداد را منتشر کند تا بتوانید آن را بپذیرید.</Text></View>
          ) : (
            <>
              <Text style={styles.sectionTitle} typographyRole="heading">قرارداد همکاری ـ نسخه {agreement.version}</Text>
              <ScrollView style={styles.agreementBox} nestedScrollEnabled><Text selectable style={styles.agreementText} typographyRole="paragraph">{agreement.content}</Text></ScrollView>
              <Pressable onPress={() => void shareAgreement()} style={styles.secondaryButton}>
                <FileText size={17} color={colors.teal} /><Text style={styles.secondaryText} typographyRole="preserve">دریافت یا اشتراک‌گذاری متن قرارداد</Text>
              </Pressable>
              {compliance?.agreementAccepted ? (
                <View style={styles.success}><CheckCircle2 size={18} color="#15803d" /><Text style={styles.successText} typographyRole="preserve">پذیرش نسخه جاری قرارداد ثبت شده است.</Text></View>
              ) : (
                <>
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: acceptedCheck }} onPress={() => setAcceptedCheck(value => !value)} style={styles.checkRow}>
                    <View style={[styles.checkBox, acceptedCheck && styles.checkBoxChecked]}>{acceptedCheck ? <CheckCircle2 size={16} color="#fff" /> : null}</View>
                    <Text style={styles.body} typographyRole="paragraph">متن کامل قرارداد را مطالعه کردم و با آن موافقم.</Text>
                  </Pressable>
                  {button('ثبت پذیرش قرارداد', () => void acceptAgreement(), !acceptedCheck)}
                </>
              )}
            </>
          )}

          {compliance?.agreementAccepted && (
            <>
              <View style={styles.separator} />
              <Text style={styles.sectionTitle} typographyRole="heading">ارائه سفته ضمانت</Text>
              <Text style={styles.body} typographyRole="paragraph">مبلغ ضمانت: {compliance.settings.guaranteeAmount?.toLocaleString('fa-IR')} {compliance.settings.currencyUnit}</Text>
              {guarantee ? (
                <View style={styles.notice}>
                  <Clock size={19} color={colors.amberText} />
                  <Text style={styles.noticeText} typographyRole="paragraph">{STATUS_TEXT[guarantee.status] || 'وضعیت ضمانت ثبت شده است.'}{guarantee.receiptNumber ? '\nشماره رسید: ' + guarantee.receiptNumber : ''}{guarantee.reviewNote ? '\nتوضیح مدیریت: ' + guarantee.reviewNote : ''}</Text>
                </View>
              ) : null}

              {needsTracking ? (
                <>
                  <Text style={styles.fieldLabel} typographyRole="heading">کد رهگیری پستی اصل سفته</Text>
                  <TextInput value={trackingCode} onChangeText={setTrackingCode} placeholder="کد رهگیری مرسوله" placeholderTextColor={colors.muted} style={styles.input} autoCapitalize="characters" />
                  {button('ثبت کد رهگیری', () => void submitTracking(), trackingCode.trim().length < 5)}
                </>
              ) : null}
              {needsOriginal ? <Text style={styles.noticeText} typographyRole="paragraph">پس از تأیید اولیه تصویر، اصل سفته را حضوری تحویل دهید. فعال‌سازی فقط پس از ثبت دریافت اصل سفته توسط مدیریت انجام می‌شود.</Text> : null}

              {canSubmitGuarantee ? (
                <>
                  <View style={styles.choiceRow}>
                    {choice('سفته کاغذی', method === 'PAPER', () => setMethod('PAPER'))}
                    {choice('سفته الکترونیکی', method === 'ELECTRONIC', () => setMethod('ELECTRONIC'))}
                  </View>
                  {method === 'PAPER' ? (
                    <>
                      <Text style={styles.fieldLabel} typographyRole="heading">روش تحویل اصل سفته</Text>
                      <View style={styles.choiceRow}>
                        {choice('ارسال پستی', deliveryMethod === 'POST', () => setDeliveryMethod('POST'))}
                        {choice('تحویل حضوری', deliveryMethod === 'IN_PERSON', () => setDeliveryMethod('IN_PERSON'))}
                      </View>
                      <Pressable onPress={() => void pickPaperImage()} style={styles.uploadButton}>
                        <Upload size={18} color={colors.teal} />
                        <Text style={styles.secondaryText} typographyRole="preserve">{paperImage ? 'تصویر سفته انتخاب شد' : 'انتخاب تصویر سفته از گالری'}</Text>
                      </Pressable>
                      {deliveryMethod === 'POST' ? (
                        <><Text style={styles.fieldLabel} typographyRole="heading">کد رهگیری پستی (در صورت آماده بودن)</Text><TextInput value={trackingCode} onChangeText={setTrackingCode} placeholder="می‌توانید بعداً هم ثبت کنید" placeholderTextColor={colors.muted} style={styles.input} autoCapitalize="characters" /></>
                      ) : <Text style={styles.body} typographyRole="paragraph">تصویر فقط برای بررسی اولیه است؛ اصل سفته باید حضوری تحویل شود.</Text>}
                      {button('ارسال تصویر سفته برای بررسی اولیه', () => void submitPaper(), !paperImage)}
                    </>
                  ) : (
                    <>
                      <Text style={styles.fieldLabel} typographyRole="heading">نام بانک یا سامانه صادرکننده</Text>
                      <TextInput value={provider} onChangeText={setProvider} placeholder="نام مرجع صادرکننده" placeholderTextColor={colors.muted} style={styles.input} />
                      <Text style={styles.fieldLabel} typographyRole="heading">شناسه یکتای سفته الکترونیکی</Text>
                      <TextInput value={electronicReference} onChangeText={setElectronicReference} placeholder="شناسه رسمی سفته" placeholderTextColor={colors.muted} style={styles.input} autoCapitalize="characters" />
                      <Text style={styles.noticeText} typographyRole="paragraph">ثبت شناسه به معنی تأیید اصالت نیست؛ مدیریت اطلاعات را در مرجع رسمی بررسی می‌کند.</Text>
                      {button('ارسال اطلاعات سفته الکترونیکی', () => void submitElectronic(), provider.trim().length < 2 || electronicReference.trim().length < 4)}
                    </>
                  )}
                </>
              ) : null}
            </>
          )}
          {error ? <Text accessibilityRole="alert" style={styles.error} typographyRole="paragraph">{error}</Text> : null}
          {button('بازخوانی وضعیت', () => void loadCompliance(), loading)}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false };
const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: 12 },
  container: { padding: 16, flexGrow: 1, alignItems: 'center', gap: 12 },
  logout: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 12 },
  logoutText: { ...type.bold, ...fa, color: colors.muted, fontSize: 12 },
  card: { width: '100%', maxWidth: 520, backgroundColor: ui.surface, borderRadius: 22, padding: 18, gap: 14, elevation: 3 },
  heading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  title: { ...type.bold, ...fa, color: colors.text, fontSize: 18, flexShrink: 1 , textAlign: 'center'},
  body: { ...type.regular, ...fa, color: colors.muted, fontSize: 13, lineHeight: 22, textAlign: 'right' },
  sectionTitle: { ...type.bold, ...fa, color: colors.text, fontSize: 15, textAlign: 'center' },
  agreementBox: { maxHeight: 420, backgroundColor: ui.surfaceMuted, borderColor: ui.inputBorder, borderWidth: 1, borderRadius: 14, padding: 12 },
  agreementText: { ...type.regular, ...fa, color: colors.text, fontSize: 12, lineHeight: 23, textAlign: 'right' },
  secondaryButton: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: ui.tealBorder, borderRadius: 12, padding: 12 },
  secondaryText: { ...type.bold, ...fa, color: colors.teal, fontSize: 13 },
  checkRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 6 },
  checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: ui.inputBorder, alignItems: 'center', justifyContent: 'center' },
  checkBoxChecked: { backgroundColor: colors.teal, borderColor: colors.teal },
  button: { minHeight: 48, borderRadius: 12, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { ...type.bold, ...fa, color: '#fff', fontSize: 14 },
  separator: { height: 1, backgroundColor: ui.divider, marginVertical: 4 },
  choiceRow: { flexDirection: 'row-reverse', gap: 8 },
  choice: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: ui.inputBorder, borderRadius: 10, paddingHorizontal: 8 },
  choiceSelected: { backgroundColor: ui.successBg, borderColor: colors.teal },
  choiceText: { ...type.regular, ...fa, color: colors.muted, fontSize: 12 },
  choiceTextSelected: { ...type.bold, color: colors.teal },
  fieldLabel: { ...type.bold, ...fa, color: colors.text, fontSize: 13, textAlign: 'center' },
  input: { ...type.regular, ...fa, minHeight: 46, borderWidth: 1, borderColor: ui.inputBorder, borderRadius: 10, paddingHorizontal: 12, color: colors.text, backgroundColor: ui.inputBg, textAlign: 'right' },
  uploadButton: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: ui.tealBorder, borderRadius: 12, minHeight: 52 },
  notice: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, padding: 12, borderRadius: 12, backgroundColor: colors.amberBg },
  noticeText: { ...type.regular, ...fa, color: colors.amberText, fontSize: 12, lineHeight: 21, textAlign: 'right', flex: 1 },
  success: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: ui.successBg },
  successText: { ...type.bold, ...fa, color: ui.successText, fontSize: 12 },
  error: { ...type.regular, ...fa, color: ui.dangerText, fontSize: 12, textAlign: 'right' },
});
