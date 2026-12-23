import React, { useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator
} from 'react-native';
import { User, Briefcase, Phone, Sparkles, ShieldCheck } from 'lucide-react-native';
import { apiFetch } from '../../api/apiClient';
import { colors } from '../../theme';
import { AppText as Text } from '../../theme/AppText';

export type UserRole = 'CUSTOMER' | 'WORKER';

export interface NativeAuthUser {
  id: string;
  phone: string;
  name: string;
  avatar: string;
  role: string;
  status?: string;
  isProfileComplete?: boolean;
}

interface NativeAuthScreenProps {
  onLogin: (user: NativeAuthUser, token: string, role: UserRole) => void;
}

export const NativeAuthScreen: React.FC<NativeAuthScreenProps> = ({ onLogin }) => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('CUSTOMER');
  const [step, setStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleNext = async () => {
    if (!phoneNumber || phoneNumber.trim().length < 10) {
      setErrorMessage('لطفاً یک شماره همراه معتبر وارد فرمایید.');
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    const res = await apiFetch('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ phone: phoneNumber }),
    });
    setLoading(false);
    if (res.success) {
      setStep(2);
      setInfoMessage(res.message || 'کد تایید صادر شد.');
      setOtpCode('');
    } else {
      setErrorMessage(res.message || 'ارسال کد ناموفق بود.');
    }
  };

  const handleVerify = async () => {
    if (otpCode.trim().length !== 4) {
      setErrorMessage('کد تایید ۴ رقمی را وارد کنید.');
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    const res = await apiFetch('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone: phoneNumber, code: otpCode, role: selectedRole }),
    });
    setLoading(false);
    if (res.success && res.user && typeof res.token === 'string') {
      onLogin(res.user, res.token, selectedRole);
    } else {
      setErrorMessage(res.message || 'کد تایید نادرست است.');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          <View style={styles.brandIcon}>
            <Sparkles size={26} color="#fff" />
          </View>
          <View>
            <Text style={[styles.brandTitle, { textAlign: 'right' }]} typographyRole="iconHeading">پاکشو</Text>
            <Text style={[styles.brandSubtitle, { textAlign: 'right' }]} typographyRole="iconHeading">ورود واقعی به سرور (شبیه‌ساز وب)</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.header}>
            <ShieldCheck size={24} color={colors.teal} />
            <Text style={[[styles.title, { flex: 1 }], { textAlign: 'auto' }]} typographyRole="iconHeading">{step === 1 ? 'ورود / ثبت‌نام' : 'تایید کد'}</Text>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText} typographyRole="paragraph">{errorMessage}</Text>
            </View>
          ) : null}
          {infoMessage && !errorMessage ? (
            <View style={styles.hintBox}>
              <Text style={styles.hintText} typographyRole="paragraph">{infoMessage}</Text>
            </View>
          ) : null}

          {step === 1 ? (
            <>
              <Text style={styles.inputLabel} typographyRole="heading">نقش</Text>
              <View style={styles.roleRow}>
                <Pressable
                  onPress={() => setSelectedRole('CUSTOMER')}
                  style={[styles.roleChip, selectedRole === 'CUSTOMER' && styles.roleChipActive]}
                >
                  <User size={14} color={selectedRole === 'CUSTOMER' ? '#fff' : '#64748b'} />
                  <Text style={[styles.roleChipText, selectedRole === 'CUSTOMER' && styles.roleChipTextActive]} typographyRole="preserve">
                    مشتری
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setSelectedRole('WORKER')}
                  style={[styles.roleChip, selectedRole === 'WORKER' && styles.roleChipActive]}
                >
                  <Briefcase size={14} color={selectedRole === 'WORKER' ? '#fff' : '#64748b'} />
                  <Text style={[styles.roleChipText, selectedRole === 'WORKER' && styles.roleChipTextActive]} typographyRole="preserve">
                    متخصص
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.inputLabel} typographyRole="heading">شماره همراه</Text>
              <View style={styles.inputWrapper}>
                <Phone size={18} color="#64748b" />
                <TextInput
                  style={styles.input}
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                  keyboardType="phone-pad"
                  placeholder="۰۹۱۲xxxxxxx"
                  placeholderTextColor="#94a3b8"
                />
              </View>
              <Pressable onPress={() => void handleNext()} disabled={loading} style={styles.submitButton}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitButtonText} typographyRole="preserve">ارسال کد</Text>}
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.inputLabel} typographyRole="heading">کد ۴ رقمی</Text>
              <TextInput
                style={[styles.input, styles.otpInput]}
                value={otpCode}
                onChangeText={setOtpCode}
                keyboardType="numeric"
                maxLength={4}
                placeholder="کد ۴ رقمی"
                placeholderTextColor="#94a3b8"
              />
              <Pressable onPress={() => void handleVerify()} disabled={loading} style={styles.submitButton}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitButtonText} typographyRole="preserve">تایید و ورود</Text>}
              </Pressable>
              <Pressable onPress={() => setStep(1)} style={styles.backButton}>
                <Text style={styles.backButtonText} typographyRole="preserve">تغییر شماره</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { padding: 20, gap: 16 },
  brandRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 8 },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: { color: colors.text, fontWeight: '900', fontSize: 20, textAlign: 'center' },
  brandSubtitle: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontWeight: '800', fontSize: 16 , textAlign: 'center'},
  errorBox: { backgroundColor: '#fee2e2', borderRadius: 10, padding: 10 },
  errorText: { color: '#b91c1c', textAlign: 'right', fontSize: 12 },
  hintBox: { backgroundColor: colors.tealSoft, borderRadius: 10, padding: 10 },
  hintText: { color: colors.tealDark, textAlign: 'right', fontSize: 12 },
  inputLabel: { color: colors.text, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  roleRow: { flexDirection: 'row-reverse', gap: 8 },
  roleChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  roleChipActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  roleChipText: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  roleChipTextActive: { color: '#fff' },
  inputWrapper: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  input: { flex: 1, color: colors.text, paddingVertical: 12, textAlign: 'right' },
  otpInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
  },
  submitButton: {
    backgroundColor: colors.teal,
    borderRadius: 12,
    minHeight: 48,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButtonText: { color: '#fff', fontWeight: '800' },
  backButton: { alignItems: 'center', paddingVertical: 8 },
  backButtonText: { color: '#94a3b8', fontSize: 12 },
});
