import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '../../../theme';
import { AppText as Text } from '../../../theme/AppText';

interface EmptyCleanersStateProps {
  isSearching: boolean;
  onResetFilters: () => void;
}

export const EmptyCleanersState: React.FC<EmptyCleanersStateProps> = ({
  isSearching,
  onResetFilters,
}) => (
  <View style={styles.container}>
    <Text style={[styles.title, { alignSelf: 'stretch' }]} typographyRole="heading">
      {isSearching ? 'نظافتچی‌ای با این جستجو پیدا نشد' : 'بازارگاه متخصصین به سرور وصل نیست'}
    </Text>
    <Text style={[styles.subtitle, { alignSelf: 'stretch' }]} typographyRole="paragraph">
      {isSearching
        ? 'فیلتر یا عبارت جستجو را تغییر دهید و دوباره تلاش کنید.'
        : 'فهرست نمایشی حذف شده است. سفارش‌ها از مسیر پذیرش متخصص واقعی انجام می‌شود.'}
    </Text>
    <Pressable onPress={onResetFilters} style={styles.button}>
      <Text style={styles.buttonText} typographyRole="preserve">بازنشانی فیلترها</Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a',
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 16,
  },
  button: {
    backgroundColor: colors.teal,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 12,
  },
});
