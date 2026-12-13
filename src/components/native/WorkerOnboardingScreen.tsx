import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ShieldCheck, Clock, CheckCircle2, CreditCard, MapPin, AlertTriangle } from 'lucide-react-native';
import { apiFetch } from '../../api/apiClient';
import { loadServiceAreaCatalog } from '../../api/serviceAreas';
import { RTL_SINGLE_LINE_INPUT } from './rtlInput';
import { formatBirthDateInput } from '../../features/worker/formatBirthDateInput';
import { colors, type } from '../../theme';
import { loadWorkerCommissionPolicy, type WorkerCommissionPolicy } from '../../features/worker/services/workerFinance';
import { UserData } from '../../types/user';
import {
  ID_DOC_SIZE_HINT,
  prepareIdDocumentFromBase64,
  type PreparedIdDoc,
} from '../../features/worker/prepareIdDocument';
import { AppText as Text } from '../../theme/AppText';

interface WorkerOnboardingScreenProps {
  user: UserData;
  onUpdateUser: (updatedUser: UserData) => void;
  onLogout: () => void;
}

type SelectedIdDoc = PreparedIdDoc & { label: string };
const DOCUMENTS = [
  { kind: 'nationalId', label: 'تصویر کارت ملی' },
  { kind: 'birthCertificate', label: 'کپی شناسنامه' },
  { kind: 'criminalRecord', label: 'گواهی عدم سوءپیشینه' },
] as const;
type DocumentKind = typeof DOCUMENTS[number]['kind'];
type IdentityDocumentSummary = { present: boolean; review: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MISSING' };
type IdentityDocumentSummaryMap = Partial<Record<DocumentKind, IdentityDocumentSummary>>;

function identityDocumentStatusLabel(summary?: IdentityDocumentSummary): string {
  if (!summary?.present) return 'ثبت نشده';
  if (summary.review === 'APPROVED') return 'تأیید شده';
  if (summary.review === 'REJECTED') return 'نیازمند اصلاح';
  return 'در انتظار بررسی';
}

export const WorkerOnboardingScreen: React.FC<WorkerOnboardingScreenProps> = ({
  user,
  onUpdateUser,
  onLogout,
}) => {
  const [name, setName] = useState(user.name || '');
  const [nationalId, setNationalId] = useState('');
  const [birthDate, setBirthDate] = useState(user.birthDate || '');
  const [address, setAddress] = useState(user.address || '');
  const [city, setCity] = useState(user.city || '');
  const [bankSheba, setBankSheba] = useState('');
  const [documents, setDocuments] = useState<Partial<Record<DocumentKind, SelectedIdDoc>>>({});
  const [existingDocumentStatus, setExistingDocumentStatus] = useState<IdentityDocumentSummaryMap>({});
  const [identityDocumentsLoading, setIdentityDocumentsLoading] = useState(true);
  const [identityDocumentsError, setIdentityDocumentsError] = useState<string | null>(null);
  const [editingDocuments, setEditingDocuments] = useState(false);
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState<DocumentKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [commissionPolicy, setCommissionPolicy] = useState<WorkerCommissionPolicy | null>(null);
  const [commissionPolicyLoading, setCommissionPolicyLoading] = useState(true);
  const [commissionPolicyError, setCommissionPolicyError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const fieldY = useRef<Record<string, number>>({});

  const refreshIdentityDocuments = useCallback(async () => {
    setIdentityDocumentsLoading(true);
    setIdentityDocumentsError(null);
    try {
      const result = await apiFetch('/workers/me/identity-documents');
      if (result.success && result.identityDocuments) {
        setExistingDocumentStatus(result.identityDocuments as IdentityDocumentSummaryMap);
      } else {
        setIdentityDocumentsError(result.message || 'دریافت وضعیت مدارک با خطا مواجه شد.');
      }
    } catch {
      setIdentityDocumentsError('دریافت وضعیت مدارک با خطا مواجه شد.');
    } finally {
      setIdentityDocumentsLoading(false);
    }
  }, []);

  const refreshCommissionPolicy = async () => {
    setCommissionPolicyLoading(true);
    setCommissionPolicyError(null);
    const result = await loadWorkerCommissionPolicy();
    if (result.success) setCommissionPolicy(result.value);
    else { setCommissionPolicy(null); setCommissionPolicyError(result.message); }
    setCommissionPolicyLoading(false);
  };

  useEffect(() => { void refreshIdentityDocuments(); }, [refreshIdentityDocuments, user.id]);
  useEffect(() => { void refreshCommissionPolicy(); }, []);
  useEffect(() => {
    if (user.city) return;
    const controller = new AbortController();
    void loadServiceAreaCatalog(controller.signal).then(result => {
      if (controller.signal.aborted || !result.catalog) return;
      const initial = result.catalog.cities.find(value => value.id === result.catalog!.defaultCityId);
      if (initial) setCity(current => current || initial.name);
    });
    return () => controller.abort();
  }, [user.city]);

  const scrollFieldIntoView = (key: string) => {
    const y = fieldY.current[key];
    if (typeof y !== 'number' || !scrollRef.current) return;
    // کمی بالاتر از فیلد نگه دار تا زیر کیبورد نماند
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 24), animated: true });
    });
  };

  // اگر مدارک ارسال شده و در انتظار بررسی است:
  if (user.status === 'PENDING_VERIFICATION' && !editingDocuments) {
    return (
      <ScrollView contentContainerStyle={styles.statusContainer}>
        <View style={styles.statusCard}>
          <View style={styles.statusIconWrapper}>
            <Clock size={40} color="#eab308" />
          </View>
          <Text style={[styles.statusTitle, { textAlign: 'center' }]} typographyRole="iconHeading">مدارک شما در حال بررسی است</Text>
          <Text style={styles.statusDesc} typographyRole="paragraph">
            اطلاعات هویتی و مدارک شما توسط مدیریت در حال بررسی است. پس از تأیید نهایی، پنل دریافت سفارش‌ها برای شما فعال خواهد شد.
          </Text>

          <View style={styles.timeline}>
            <View style={styles.timelineItem}>
              <CheckCircle2 size={18} color="#16a34a" />
              <Text style={styles.timelineTextDone} typographyRole="preserve">ثبت‌نام اولیه و ثبت شماره همراه</Text>
            </View>
            <View style={styles.timelineItem}>
              <CheckCircle2 size={18} color="#16a34a" />
              <Text style={styles.timelineTextDone} typographyRole="preserve">تکمیل اطلاعات هویتی و مدارک</Text>
            </View>
            <View style={styles.timelineItem}>
              <Clock size={18} color="#eab308" />
              <Text style={styles.timelineTextActive} typographyRole="preserve">بررسی مدارک (در حال انجام)</Text>
            </View>
            <View style={styles.timelineItem}>
              <ShieldCheck size={18} color="#94a3b8" />
              <Text style={styles.timelineTextNext} typographyRole="preserve">تأیید نهایی و شروع کار در اپ</Text>
            </View>
          </View>
          <View style={styles.identityDocumentStatusCard}>
            <Text style={styles.identityDocumentStatusTitle} typographyRole="heading">وضعیت مدارک هویتی</Text>
            {identityDocumentsLoading ? (
              <ActivityIndicator size="small" color="#0f766e" />
            ) : identityDocumentsError ? (
              <View>
                <Text style={styles.docHint} typographyRole="paragraph">{identityDocumentsError}</Text>
                <Pressable onPress={refreshIdentityDocuments}>
                  <Text style={styles.identityDocumentRetry} typographyRole="preserve">تلاش مجدد برای دریافت وضعیت</Text>
                </Pressable>
              </View>
            ) : DOCUMENTS.map(({ kind, label }) => (
              <View key={kind} style={styles.identityDocumentStatusRow}>
                <Text style={styles.identityDocumentStatusLabel} typographyRole="heading">{label}</Text>
                <Text style={styles.identityDocumentStatusValue} typographyRole="preserve">{identityDocumentStatusLabel(existingDocumentStatus[kind])}</Text>
              </View>
            ))}
          </View>
          <Pressable onPress={() => setEditingDocuments(true)} style={styles.editDocumentsButton}>
            <Text style={styles.submitBtnText} typographyRole="preserve">اصلاح یا تکمیل مدارک</Text>
          </Pressable>
          <Pressable onPress={onLogout} style={styles.logoutButton}>
            <Text style={styles.logoutText} typographyRole="preserve">خروج از حساب</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  // فرم ثبت اطلاعات و ارسال مدارک هویتی
  const handleSubmitDocs = async () => {
    if (!commissionPolicy) {
      setErrorMsg('پیش از ارسال مدارک باید درصد جاری کمیسیون از سرور دریافت شود.');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('لطفاً نام و نام خانوادگی را وارد کنید.');
      return;
    }
    const nationalIdDigits = nationalId
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/\D/g, '');
    if (!/^\d{10}$/.test(nationalIdDigits)) {
      setErrorMsg('کد ملی باید دقیقاً ۱۰ رقم باشد.');
      return;
    }
    const shebaNormalized = bankSheba
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/\s+/g, '')
      .toUpperCase();
    if (shebaNormalized && !/^IR\d{24}$/.test(shebaNormalized)) {
      setErrorMsg('شماره شبا باید با IR و ۲۴ رقم باشد (مثال: IR062960000000100324200001).');
      return;
    }
    const missing = DOCUMENTS.find(({ kind }) => !documents[kind] && !existingDocumentStatus[kind]?.present);
    if (missing) {
      setErrorMsg(missing.label + ' الزامی است.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    const res = await apiFetch('/users/worker-onboarding', {
      method: 'PUT',
      body: JSON.stringify({
        userId: user.id,
        name: name.trim(),
        nationalId: nationalIdDigits,
        birthDate,
        address,
        city,
        ...(shebaNormalized ? { bankSheba: shebaNormalized } : {}),
        identityDocuments: Object.fromEntries(DOCUMENTS.flatMap(({ kind }) => {
          const doc = documents[kind];
          return doc ? [[kind, { mimeType: doc.mimeType, data: doc.data }]] : [];
        })),
      })
    });

    if (res.success && res.user) {
      await refreshIdentityDocuments();
      setDocuments({});
      setEditingDocuments(false);
      onUpdateUser(res.user);
    } else {
      setErrorMsg(res.message || 'خطا در ثبت مدارک.');
    }
    setLoading(false);
  };

  const handlePickIdDoc = async (kind: DocumentKind) => {
    setErrorMsg(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorMsg(
        permission.canAskAgain === false
          ? 'دسترسی گالری غیرفعال است. از تنظیمات گوشی اجازهٔ تصاویر را برای اپ متخصص فعال کنید.'
          : 'برای انتخاب مدرک، اجازهٔ دسترسی به تصاویر لازم است.'
      );
      return;
    }
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        base64: true,
      });
    } catch {
      setErrorMsg('باز کردن گالری ممکن نشد. اگر مشکل ادامه داشت، با پشتیبانی تماس بگیرید.');
      return;
    }
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setPicking(kind);
    try {
      const prepared = prepareIdDocumentFromBase64(asset.base64 || '');
      if (!prepared.ok) {
        setDocuments(current => { const next = { ...current }; delete next[kind]; return next; });
        setErrorMsg(prepared.message);
        return;
      }
      setDocuments(current => ({
        ...current,
        [kind]: { ...prepared.doc, label: asset.fileName || 'تصویر مدرک' },
      }));
    } finally {
      setPicking(null);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        <Pressable accessibilityRole="button" onPress={onLogout} style={styles.logoutButton}>
          <Text style={styles.logoutText} typographyRole="preserve">خروج از حساب</Text>
        </Pressable>
        <View style={styles.formCard}>
          <View style={styles.header}>
            <ShieldCheck size={26} color={colors.teal} style={styles.headerIcon} />
            <Text style={[[styles.title, { alignSelf: 'stretch' }], { textAlign: 'center' }]} typographyRole="iconHeading">ثبت‌نام و احراز هویت متخصصین</Text>
          </View>
          <Text style={styles.subtitle} typographyRole="paragraph">
            برای تأیید هویت و فعال شدن حساب، لطفاً اطلاعات زیر را کامل کنید.
          </Text>

          <View style={styles.financeDisclosure}>
            <Text style={styles.financeDisclosureTitle} typographyRole="heading">شرایط پرداخت و کمیسیون</Text>
            {commissionPolicyLoading ? <Text style={styles.financeDisclosureRateText} typographyRole="preserve">در حال دریافت درصد جاری از سرور…</Text> : null}
            {commissionPolicy ? <Text style={styles.financeDisclosureRateText} typographyRole="preserve">درصد جاری کمیسیون: {commissionPolicy.ratePercent}٪</Text> : null}
            <Text style={styles.financeDisclosureText} typographyRole="paragraph">مشتری هزینه کار را مستقیم به شما می‌پردازد. کمیسیون شرکت از اعتبار کیف پول شما کسر می‌شود. اگر مانده کیف پول منفی باشد، امکان پذیرش سفارش جدید</Text>
            <Text style={styles.financeDisclosureFinalLine} typographyRole="paragraph">ندارید.</Text>
            {commissionPolicyError ? <View><Text accessibilityRole="alert" style={styles.financeDisclosureError} typographyRole="paragraph">{commissionPolicyError}</Text><Pressable onPress={() => void refreshCommissionPolicy()} disabled={commissionPolicyLoading}><Text style={styles.financeRetry} typographyRole="preserve">دریافت دوباره</Text></Pressable></View> : null}
          </View>

          {user.status === 'REJECTED' && (
            <Text style={styles.errorText} typographyRole="paragraph">مدارک دارای وضعیت «نیازمند اصلاح» را جایگزین کنید. اگر مدرکی ثبت نشده، آن را اضافه کنید. نیازی به ارسال دوبارهٔ مدارک تأییدشده نیست.</Text>
          )}
          {errorMsg && (
            <View style={styles.errorBox}>
              <AlertTriangle size={16} color="#b91c1c" />
              <Text style={styles.errorText} typographyRole="paragraph">{errorMsg}</Text>
            </View>
          )}

          {/* نام و نام خانوادگی */}
          <Text style={styles.label} typographyRole="heading">نام و نام خانوادگی کامل:</Text>
          <View
            onLayout={(e) => {
              fieldY.current.name = e.nativeEvent.layout.y;
            }}
          >
            <TextInput
              {...RTL_SINGLE_LINE_INPUT}
              style={styles.input}
              value={name}
              onChangeText={setName}
              onFocus={() => scrollFieldIntoView('name')}
              placeholder="نام و نام خانوادگی"
              placeholderTextColor="#94a3b8"
              returnKeyType="next"
            />
          </View>

          {/* کد ملی */}
          <Text style={styles.label} typographyRole="heading">کد ملی ۱۰ رقمی:</Text>
          <View
            onLayout={(e) => {
              fieldY.current.nationalId = e.nativeEvent.layout.y;
            }}
          >
            <TextInput
              {...RTL_SINGLE_LINE_INPUT}
              style={styles.input}
              value={nationalId}
              onChangeText={setNationalId}
              onFocus={() => scrollFieldIntoView('nationalId')}
              keyboardType="number-pad"
              maxLength={10}
              placeholder="۰۰۱۲۳۴۵۶۷۸"
              placeholderTextColor="#94a3b8"
              returnKeyType="next"
            />
          </View>

          {/* تاریخ تولد */}
          <Text style={styles.label} typographyRole="heading">تاریخ تولد:</Text>
          <View
            onLayout={(e) => {
              fieldY.current.birthDate = e.nativeEvent.layout.y;
            }}
          >
            <TextInput
              {...RTL_SINGLE_LINE_INPUT}
              style={styles.input}
              value={birthDate}
              onChangeText={(value) => setBirthDate(formatBirthDateInput(value))}
              onFocus={() => scrollFieldIntoView('birthDate')}
              keyboardType="number-pad"
              placeholder="۱۳۶۸/۰۵/۱۲"
              placeholderTextColor="#94a3b8"
              returnKeyType="next"
            />
            <Text style={styles.docHint} typographyRole="paragraph">
              فقط رقم‌ها را وارد کنید؛ اسلش به‌صورت خودکار اضافه می‌شود.
            </Text>
          </View>

          {DOCUMENTS.map(({ kind, label }) => (
            <View key={kind}>
              <Text style={styles.label} typographyRole="heading">{label}:</Text>
              <Text style={styles.docHint} typographyRole="paragraph">
                {documents[kind]
                  ? 'تصویر جدید انتخاب شده و پس از ارسال جایگزین می‌شود.'
                  : identityDocumentsLoading
                    ? 'در حال دریافت وضعیت مدرک قبلی...'
                    : identityDocumentsError
                      ? 'وضعیت مدرک قبلی دریافت نشد؛ برای اطمینان دوباره تلاش کنید.'
                      : existingDocumentStatus[kind]?.present
                        ? 'مدرک قبلی ثبت شده است: ' + identityDocumentStatusLabel(existingDocumentStatus[kind]) + '. برای تعویض، تصویر جدید انتخاب کنید.'
                        : 'این مدرک هنوز ثبت نشده است.'}
              </Text>
              {identityDocumentsError ? (
                <Pressable onPress={refreshIdentityDocuments}>
                  <Text style={styles.identityDocumentRetry} typographyRole="preserve">تلاش مجدد برای دریافت وضعیت</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => void handlePickIdDoc(kind)} style={[styles.input, styles.docInput]} disabled={picking !== null || loading}>
                {picking === kind ? (
                  <View style={styles.docRow}>
                    <ActivityIndicator size="small" color="#0f766e" />
                    <Text style={styles.docPlaceholder} typographyRole="preserve">در حال آماده‌سازی تصویر...</Text>
                  </View>
                ) : (
                  <Text style={documents[kind] ? styles.docPickedText : styles.docPlaceholder} typographyRole="preserve">
                    {documents[kind] ? 'انتخاب شد: ' + documents[kind]!.label : existingDocumentStatus[kind]?.present ? 'جایگزینی تصویر از گالری' : 'انتخاب تصویر از گالری'}
                  </Text>
                )}
              </Pressable>
              <Text style={styles.docHint} typographyRole="paragraph">{ID_DOC_SIZE_HINT}</Text>
            </View>
          ))}

          {/* شهر و محدوده فعالیت */}
          <Text style={styles.label} typographyRole="heading">شهر و محدوده فعالیت:</Text>
          <View
            style={styles.inputWrapper}
            onLayout={(e) => {
              fieldY.current.city = e.nativeEvent.layout.y;
            }}
          >
            <MapPin size={18} color="#64748b" />
            <TextInput
              {...RTL_SINGLE_LINE_INPUT}
              style={styles.inputInner}
              value={city}
              onChangeText={setCity}
              onFocus={() => scrollFieldIntoView('city')}
              placeholder="مثال: تهران"
              placeholderTextColor="#94a3b8"
              returnKeyType="next"
            />
          </View>

          {/* آدرس محل سکونت */}
          <Text style={styles.label} typographyRole="heading">آدرس کامل سکونت:</Text>
          <View
            onLayout={(e) => {
              fieldY.current.address = e.nativeEvent.layout.y;
            }}
          >
            <TextInput
              {...RTL_SINGLE_LINE_INPUT}
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              onFocus={() => scrollFieldIntoView('address')}
              placeholder="تهران، خیابان شریعتی..."
              placeholderTextColor="#94a3b8"
              returnKeyType="next"
            />
          </View>

          {/* اطلاعات بانکی / شبا */}
          <Text style={styles.label} typographyRole="heading">شماره شبا (اختیاری):</Text>
          <View
            style={styles.inputWrapper}
            onLayout={(e) => {
              fieldY.current.bankSheba = e.nativeEvent.layout.y;
            }}
          >
            <CreditCard size={18} color="#64748b" />
            <TextInput
              style={[styles.inputInner, styles.shebaInput]}
              value={bankSheba}
              onChangeText={setBankSheba}
              onFocus={() => scrollFieldIntoView('bankSheba')}
              autoCapitalize="characters"
              placeholder="IR..."
              placeholderTextColor="#94a3b8"
              returnKeyType="done"
            />
          </View>
          <Text style={styles.docHint} typographyRole="paragraph">ثبت شبا برای احراز هویت لازم نیست؛ هنگام تسویه‌حساب باید شماره شبای معتبر و متعلق به خودتان ثبت و تأیید شود.</Text>

          <Pressable onPress={handleSubmitDocs} disabled={loading || picking !== null || commissionPolicyLoading || !commissionPolicy} style={[styles.submitBtn, (commissionPolicyLoading || !commissionPolicy) && styles.submitDisabled]}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitBtnText} typographyRole="preserve">ارسال مدارک</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false };

const styles = StyleSheet.create({
  flex: {
    flex: 1,

  },
  container: {
    flexGrow: 1,
    padding: 16,
    paddingBottom: 220,
    alignItems: 'center',
    backgroundColor: colors.bg,

  },
  formCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    elevation: 6,

  },
  logoutButton: {
    width: '100%',
    maxWidth: 420,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  logoutText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#b91c1c',
    fontSize: 16,
  },
  header: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 6,
    marginBottom: 4,

  },
  headerIcon: {
    position: 'absolute',
    right: 0,
    top: 8,
  },
  title: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    flex: 1,
    flexShrink: 1,
    width: '100%',
    paddingHorizontal: 34,
    fontSize: 16,
    lineHeight: 23,
    color: '#0f172a',
    textAlign: 'center',

  },
  subtitle: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 18,

  },
  errorBox: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fee2e2',
    borderColor: '#fca5a5',
    borderWidth: 1,
    padding: 10,
    borderRadius: 12,
    marginBottom: 14,

  },
  errorText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#b91c1c',
    fontSize: 12,
    flex: 1,
    textAlign: 'right',

  },
  label: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#334155',
    textAlign: 'center',
    marginBottom: 6,

  },
  input: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 48,
    paddingVertical: 12,
    color: '#0f172a',
    textAlign: 'center',
    fontSize: 13,
    marginBottom: 14,
    justifyContent: 'center',

  },
  docInput: {
    marginBottom: 6,

  },
  docHint: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: '#64748b',
    fontSize: 11,
    textAlign: 'justify',
    marginBottom: 14,
    lineHeight: 18,

  },
  docRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,

  },
  docPlaceholder: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: '#94a3b8',
    fontSize: 13,
    textAlign: 'right',

  },
  docPickedText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: '#0f172a',
    fontSize: 13,
    textAlign: 'right',

  },
  inputWrapper: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 48,
    gap: 8,
    marginBottom: 14,

  },
  inputInner: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    flex: 1,
    minHeight: 44,
    color: '#0f172a',
    textAlign: 'center',
    fontSize: 13,

  },
  shebaInput: {
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  submitBtn: {
    backgroundColor: colors.teal,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 8,
    minHeight: 48,
  },
  submitDisabled: { opacity: 0.55 },
  financeDisclosure: { borderWidth: 1, borderColor: '#B9DCD9', borderRadius: 12, backgroundColor: colors.tealSoft, padding: 12, gap: 6, marginBottom: 16 },
  financeDisclosureTitle: { ...type.bold, textAlign: 'center', color: '#0c4a6e' },
  financeDisclosureRateText: { ...type.regular, writingDirection: 'rtl', textAlign: 'center', color: '#334155', lineHeight: 22 },
  financeDisclosureText: { ...type.regular, writingDirection: 'rtl', textAlign: 'justify', color: '#334155', lineHeight: 22 },
  financeDisclosureFinalLine: { ...type.regular, writingDirection: 'rtl', textAlign: 'right', color: '#334155', lineHeight: 22, marginTop: -6 },
  financeDisclosureError: { ...type.regular, textAlign: 'right', color: '#b91c1c' },
  financeRetry: { ...type.bold, textAlign: 'right', color: colors.tealDark, paddingVertical: 6 },
  submitBtnText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#ffffff',
    fontSize: 14,

  },
  editDocumentsButton: {
    backgroundColor: colors.teal,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    minHeight: 56,
    marginTop: 4,
    marginBottom: 40,
  },
  statusContainer: {
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
    backgroundColor: colors.bg,

  },
  statusCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    elevation: 6,

  },
  statusIconWrapper: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#fef9c3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,

  },
  statusTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 18,
    alignSelf: 'stretch',
    color: '#0f172a',
    textAlign: 'center',
    marginBottom: 8,

  },
  statusDesc: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,

  },
  timeline: {
    alignSelf: 'stretch',
    gap: 14,
    backgroundColor: '#f8fafc',
    padding: 16,
    borderRadius: 16,
    marginBottom: 20,

  },
  timelineItem: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,

  },
  timelineTextDone: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#166534',
    fontSize: 12,

  },
  timelineTextActive: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#854d0e',
    fontSize: 12,

  },
  timelineTextNext: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    color: '#94a3b8',
    fontSize: 12,

  },
  identityDocumentStatusCard: {
    width: '100%',
    marginTop: 14,
    marginBottom: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#D9E2EC',
    gap: 8,
  },
  identityDocumentStatusTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 4,
    textAlign: 'center',
  },
  identityDocumentStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 5,
  },
  identityDocumentStatusLabel: {
    flex: 1,
    fontSize: 13,
    color: '#334155',
  },
  identityDocumentStatusValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F766E',
  },
  identityDocumentRetry: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F766E',
  },});
