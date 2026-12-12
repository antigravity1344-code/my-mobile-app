import React, { useState } from 'react';
import { View, Pressable, StyleSheet, ScrollView, TextInput, ActivityIndicator, Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { RTL_SINGLE_LINE_INPUT } from '../../../components/native/rtlInput';
import { type, colors } from '../../../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Wallet, Crown, MapPin, Plus, Trash2, LogOut, UserRound, Camera } from 'lucide-react-native';
import { useProfile } from '../context/ProfileContext';
import { NativeAddressManagerModal } from './NativeAddressManagerModal';
import { findMainAddress } from '../mainAddress';
import { customerAvatarFitsLimit, CUSTOMER_AVATAR_TOO_LARGE } from '../customerAvatarLimit';
import type { SavedAddress } from '../types/profile';
import { apiFetch } from '../../../api/apiClient';
import { attachStoredAuthToken } from '../../../api/authToken';
import { appStorage } from '../../../utils/storage';
import { toPersianDigits } from '../../../utils/jalaliDateOptions';
import { CUSTOMER_TOKEN_KEY, saveCustomerSession } from '../../../components/native/customerLoginStorage';
import { resolveAssetBase64 } from '../../../utils/imagePickerBase64';
import { AppText as Text } from '../../../theme/AppText';

interface Props {
  onLogout: () => void;
}

export const NativeProfileScreen: React.FC<Props> = ({ onLogout }) => {
  const { profile, removeSavedAddress, setDefaultAddress, syncAuthenticatedUser } = useProfile();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [addressModalMode, setAddressModalMode] = useState<'main' | 'extra'>('extra');
  const [addressToEdit, setAddressToEdit] = useState<SavedAddress | null>(null);
  const mainAddress = findMainAddress(profile.savedAddresses);
  const otherAddresses = profile.savedAddresses.filter((addr) => addr !== mainAddress);
  const openAddressModal = (mode: 'main' | 'extra', edit: SavedAddress | null = null) => {
    setAddressModalMode(mode);
    setAddressToEdit(edit);
    setAddressModalOpen(true);
  };
  const [editName, setEditName] = useState(profile.fullName || '');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editNationalId, setEditNationalId] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<string | null>(null);

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('fa-IR').format(amount) + ' تومان';

  const pickAvatar = async () => {
    setAvatarMessage(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setAvatarMessage(
        permission.canAskAgain === false
          ? 'دسترسی گالری غیرفعال است. از تنظیمات گوشی اجازهٔ تصاویر را برای این اپ فعال کنید.'
          : 'برای انتخاب عکس پروفایل، اجازهٔ دسترسی به تصاویر لازم است.'
      );
      return;
    }
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        base64: true,
        allowsEditing: true,
        aspect: [1, 1],
      });
    } catch {
      setAvatarMessage('باز کردن گالری ممکن نشد. دوباره تلاش کنید.');
      return;
    }
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const base64 = await resolveAssetBase64(asset);
    if (!base64) {
      setAvatarMessage('خواندن عکس انتخاب‌شده ممکن نشد. لطفاً دوباره تلاش کنید.');
      return;
    }
    const mime = asset.mimeType && /^image\/(png|jpeg|jpg|webp)$/i.test(asset.mimeType) ? asset.mimeType : 'image/jpeg';
    const dataUri = `data:${mime};base64,${base64}`;

    if (!customerAvatarFitsLimit(dataUri)) {
      setAvatarMessage(CUSTOMER_AVATAR_TOO_LARGE);
      return;
    }
    setAvatarUploading(true);
    await attachStoredAuthToken(appStorage, CUSTOMER_TOKEN_KEY);
    const res = await apiFetch('/users/avatar', {
      method: 'PUT',
      body: JSON.stringify({ avatar: dataUri }),
    });
    setAvatarUploading(false);
    if (!res.success || !res.user) {
      setAvatarMessage(res.message || 'ذخیرهٔ عکس پروفایل ناموفق بود.');
      return;
    }
    syncAuthenticatedUser({
      id: res.user.id,
      name: res.user.name || '',
      phone: res.user.phone,
      avatar: res.user.avatar,
    });
    await saveCustomerSession(appStorage, res.user);
    setAvatarMessage('عکس پروفایل ذخیره شد.');
  };

  const saveIdentity = async () => {
    if (!editName.trim()) {
      setProfileMessage('نام الزامی است.');
      return;
    }
    setSavingProfile(true);
    setProfileMessage(null);
    await attachStoredAuthToken(appStorage, CUSTOMER_TOKEN_KEY);
    const res = await apiFetch('/users/customer-profile', {
      method: 'PUT',
      body: JSON.stringify({
        name: editName.trim(),
        birthDate: editBirthDate.trim() || undefined,
        nationalId: editNationalId.trim() || undefined,
      }),
    });
    setSavingProfile(false);
    if (!res.success || !res.user) {
      setProfileMessage(res.message || 'ذخیره پروفایل ناموفق بود.');
      return;
    }
    syncAuthenticatedUser({
      id: res.user.id,
      name: res.user.name || '',
      phone: res.user.phone,
      avatar: res.user.avatar,
    });
    await saveCustomerSession(appStorage, res.user);
    setEditName(res.user.name || '');
    setProfileMessage('اطلاعات شما ذخیره شد.');
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 16 + bottomInset }]}>
        <View style={styles.profileCard}>
          <Pressable onPress={() => void pickAvatar()} disabled={avatarUploading} style={styles.avatar}>
            {profile.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText} typographyRole="preserve">{profile.fullName ? profile.fullName.charAt(0) : 'ک'}</Text>
            )}
            <View style={styles.avatarBadge}>
              {avatarUploading ? <ActivityIndicator size="small" color="#fff" /> : <Camera size={12} color="#fff" />}
            </View>
          </Pressable>
          <View style={styles.userMeta}>
            <Text style={styles.name} typographyRole="preserve">{profile.fullName || ''}</Text>
            <Text style={styles.phone} typographyRole="preserve">{toPersianDigits(profile.phoneNumber || '')}</Text>
            {avatarMessage ? <Text accessibilityLiveRegion="polite" style={styles.muted} typographyRole="paragraph">{avatarMessage}</Text> : null}
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <UserRound size={16} color={colors.teal} />
            <Text style={[[styles.sectionTitle, { flex: 1 }], { textAlign: 'right' }]} typographyRole="iconHeading">ویرایش اطلاعات هویتی</Text>
          </View>
          <TextInput
            {...RTL_SINGLE_LINE_INPUT}
            style={styles.input}
            value={editName}
            onChangeText={setEditName}
            placeholder="نام و نام خانوادگی"
            placeholderTextColor="#94a3b8"
          />
          <TextInput
            {...RTL_SINGLE_LINE_INPUT}
            style={styles.input}
            value={editNationalId}
            onChangeText={setEditNationalId}
            placeholder="کد ملی ۱۰ رقمی"
            placeholderTextColor="#94a3b8"
            keyboardType="number-pad"
            maxLength={10}
          />
          <Text style={styles.muted} typographyRole="paragraph">اگر کد ملی را قبلاً ثبت کرده‌اید، وارد کردن دوبارهٔ آن اختیاری است.</Text>
          <TextInput
            {...RTL_SINGLE_LINE_INPUT}
            style={styles.input}
            value={editBirthDate}
            onChangeText={setEditBirthDate}
            placeholder="تاریخ تولد (اختیاری)"
            placeholderTextColor="#94a3b8"
          />

          <View style={styles.mainAddressBlock}>
            <View style={styles.sectionHeader}>
              <MapPin size={16} color={colors.teal} />
              <Text style={[[styles.sectionTitle, { flex: 1 }], { textAlign: 'right' }]} typographyRole="iconHeading">آدرس اصلی</Text>
            </View>
            {mainAddress ? (
              <View style={[styles.addressCard, styles.addressDefault]}>
                <View style={styles.addressTop}>
                  <Text style={[styles.addressTitle, { flex: 1 }]} typographyRole="heading">{mainAddress.title}</Text>
                  <Pressable onPress={() => openAddressModal('main', mainAddress)} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryBtnText} typographyRole="preserve">ویرایش</Text>
                  </Pressable>
                </View>
                <Text style={styles.addressLine} typographyRole="paragraph">{mainAddress.city ? `${mainAddress.city} · ` : ''}{mainAddress.district} · {mainAddress.fullAddress}</Text>
                <Text style={styles.addressLine} typographyRole="paragraph">پلاک {mainAddress.plaque}{mainAddress.unit ? ` · واحد ${mainAddress.unit}` : ''}</Text>
                <Text style={styles.addressLine} typographyRole="paragraph">{mainAddress.recipientName} · {toPersianDigits(mainAddress.contactPhone || '')}</Text>
              </View>
            ) : (
              <Pressable onPress={() => openAddressModal('main')} style={styles.mainAddressBtn}>
                <Text style={styles.mainAddressBtnText} typographyRole="preserve">ثبت آدرس اصلی</Text>
              </Pressable>
            )}
          </View>
          {profileMessage ? <Text style={styles.muted} typographyRole="paragraph">{profileMessage}</Text> : null}
          <Pressable onPress={() => void saveIdentity()} disabled={savingProfile} style={styles.saveBtn}>
            {savingProfile ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText} typographyRole="preserve">ذخیره اطلاعات</Text>}
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.subSectionTitle, { flex: 1 }]} typographyRole="heading">آدرس‌های دیگر</Text>
            <Pressable onPress={() => openAddressModal('extra')} style={styles.addBtn}>
              <Plus size={14} color="#fff" />
              <Text style={styles.addBtnText} typographyRole="preserve">افزودن</Text>
            </Pressable>
          </View>
          {otherAddresses.length === 0 ? (
            <Text style={styles.muted} typographyRole="paragraph">آدرس دیگری ثبت نشده است.</Text>
          ) : (
            otherAddresses.map((addr) => (
              <View key={addr.id} style={styles.addressCard}>
                <Text style={styles.addressTitle} typographyRole="heading">{addr.title}</Text>
                <Text style={styles.addressLine} typographyRole="paragraph">{addr.city ? `${addr.city} · ` : ''}{addr.district} · {addr.fullAddress}</Text>
                <Text style={styles.addressLine} typographyRole="paragraph">پلاک {addr.plaque}{addr.unit ? ` · واحد ${addr.unit}` : ''}</Text>
                <View style={styles.addressActions}>
                  <Pressable onPress={() => setDefaultAddress(addr.id)} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryBtnText} typographyRole="preserve">اصلی شود</Text>
                  </Pressable>
                  <Pressable onPress={() => removeSavedAddress(addr.id)} style={styles.dangerBtn}>
                    <Trash2 size={14} color="#b91c1c" />
                    <Text style={styles.dangerBtnText} typographyRole="preserve">حذف</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Crown size={16} color={colors.teal} />
            <Text style={[[styles.sectionTitle, { flex: 1 }], { textAlign: 'right' }]} typographyRole="iconHeading">باشگاه مشتریان</Text>
          </View>
          <Text style={styles.loyaltyTitle} typographyRole="heading">{profile.loyalty.title}</Text>
          <Text style={styles.muted} typographyRole="paragraph">
            {toPersianDigits(profile.loyalty.completedOrdersCount)} سفارش تکمیل‌شده
          </Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Wallet size={16} color={colors.teal} />
            <Text style={[[styles.sectionTitle, { flex: 1 }], { textAlign: 'right' }]} typographyRole="iconHeading">کیف پول</Text>
          </View>
          <Text style={styles.wallet} typographyRole="preserve">{formatCurrency(profile.walletBalance || 0)}</Text>
          <Text style={styles.muted} typographyRole="paragraph">
            امکان شارژ کیف پول به‌زودی فعال می‌شود.
          </Text>
        </View>

        <Pressable onPress={onLogout} style={styles.logoutBtn}>
          <LogOut size={16} color="#b91c1c" />
          <Text style={styles.logoutText} typographyRole="preserve">خروج از حساب</Text>
        </Pressable>
      </ScrollView>

      <NativeAddressManagerModal visible={addressModalOpen} onClose={() => setAddressModalOpen(false)} mode={addressModalMode} editAddress={addressToEdit} />
    </View>
  );
};

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 16, gap: 14 },
  profileCard: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#e2e8f0' },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: 52, height: 52, borderRadius: 26 },
  avatarText: { ...type.bold, fontWeight: '400', color: '#fff', fontSize: 20 },
  avatarBadge: {
    position: 'absolute', bottom: -2, left: -2, width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.tealDark, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#fff',
  },
  userMeta: { flex: 1, alignItems: 'flex-end', gap: 2 },
  name: { ...type.bold, ...fa, fontWeight: '400', color: '#0f172a', fontSize: 16, textAlign: 'right' },
  phone: { ...type.regular, ...fa, fontWeight: '400', color: '#475569', fontSize: 13, textAlign: 'right' },
  section: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#e2e8f0', gap: 8 },
  sectionHeaderRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  sectionHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  sectionTitle: { ...type.bold, ...fa, fontWeight: '400', color: '#0f172a', fontSize: 14, textAlign: 'center' },
  muted: { ...type.regular, ...fa, fontWeight: '400', textAlign: 'right', color: '#64748b', fontSize: 12 },
  loyaltyTitle: { ...type.bold, ...fa, fontWeight: '400', textAlign: 'center', color: '#0f172a', fontSize: 16 },
  wallet: { ...type.bold, ...fa, fontWeight: '400', textAlign: 'right', color: '#059669', fontSize: 20 },
  input: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    textAlign: 'right',
    color: '#0f172a',
    backgroundColor: '#f8fafc',
  },
  saveBtn: {
    backgroundColor: colors.teal,
    borderRadius: 12,
    minHeight: 48,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { ...type.bold, ...fa, fontWeight: '400', color: '#fff' },
  addBtn: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: 4, backgroundColor: colors.teal, paddingHorizontal: 12, borderRadius: 10 },
  addBtnText: { ...type.bold, ...fa, fontWeight: '400', color: '#fff', fontSize: 12 },
  mainAddressBlock: { marginTop: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e2e8f0', gap: 8 },
  mainAddressBtn: { alignSelf: 'stretch', minHeight: 48, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.tealSoft, borderWidth: 1, borderColor: '#7dd3fc', paddingVertical: 13, borderRadius: 12 },
  mainAddressBtnText: { ...type.bold, ...fa, fontWeight: '400', color: colors.tealDark, fontSize: 14 },
  subSectionTitle: { ...type.bold, ...fa, fontWeight: '400', textAlign: 'center', color: '#334155', fontSize: 13 },
  addressCard: { backgroundColor: '#f8fafc', borderRadius: 12, padding: 12, gap: 4, borderWidth: 1, borderColor: '#e2e8f0' },
  addressDefault: { borderColor: colors.teal, backgroundColor: colors.tealSoft },
  addressTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  addressTitle: { ...type.bold, ...fa, fontWeight: '400', color: '#0f172a', textAlign: 'center' },
  defaultBadge: { ...type.bold, ...fa, fontWeight: '400', color: colors.tealDark, backgroundColor: colors.tealSoft, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, fontSize: 10 },
  addressLine: { ...type.regular, ...fa, fontWeight: '400', textAlign: 'right', color: '#475569', fontSize: 12 },
  addressActions: { flexDirection: 'row-reverse', gap: 8, marginTop: 8 },
  secondaryBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.tealSoft },
  secondaryBtnText: { ...type.bold, ...fa, fontWeight: '400', color: colors.tealDark, fontSize: 12 },
  dangerBtn: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#fee2e2' },
  dangerBtnText: { ...type.bold, ...fa, fontWeight: '400', color: '#b91c1c', fontSize: 12 },
  logoutBtn: { minHeight: 48, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 13, backgroundColor: '#fff', borderWidth: 1, borderColor: '#fecaca', marginTop: 4 },
  logoutText: { ...type.bold, ...fa, fontWeight: '400', color: '#b91c1c' },
});
