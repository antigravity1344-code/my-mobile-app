import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { colors, shadowSm } from '../../theme/customerHome';
import { previewActive, previewScenario, setPreviewScenario, beginMapWorkerPilot, endMapWorkerPilot, type Scenario } from './previewRuntime';
import { MapWorkerPilot } from './MapWorkerPilot';
import { BookingMapPicker } from '../booking/BookingMapPicker';
import { DEFAULT_MAP_CENTER, normalizeSelectedLocation, sameSelectedLocation } from '../../services/bookingMapModel';
import type { AddressCoordinates } from '../../types/booking';
import { AppText as Text } from '../../theme/AppText';

const scenarios: Array<[Scenario, string]> = [
  ['PENDING', 'در انتظار'],
  ['ACCEPTED', 'پذیرفته‌شده'],
  ['IN_PROGRESS', 'در حال انجام'],
  ['CANCEL_REQUESTED', 'درخواست لغو'],
  ['COMPLETED', 'تکمیل‌شده'],
  ['CANCELLED', 'لغوشده'],
  ['EMPTY', 'بدون سفارش'],
  ['ERROR', 'خطای شبکه'],
];

export function RealUiPreview({ role, onExit, renderApp }: {
  role: 'customer' | 'worker';
  onExit: () => void;
  renderApp: (revision: number) => ReactNode;
}) {
  const [selected, setSelected] = useState<Scenario>(previewScenario());
  const [revision, setRevision] = useState(0);
  const w = role === 'worker';
  const [pilotOpen, setPilotOpen] = useState(false);
  const [pilotForWorker, setPilotForWorker] = useState(false);
  const [pilotPoint, setPilotPoint] = useState<AddressCoordinates | null>(null);
  const [pilotAddress, setPilotAddress] = useState('');
  const [workerPilot, setWorkerPilot] = useState(false);
  const mapPilot = !w && previewActive() && typeof __DEV__ !== 'undefined' && __DEV__ &&
    process.env.EXPO_PUBLIC_PAKSHO_MAP_FIXTURE === 'tehran' &&
    process.env.EXPO_PUBLIC_API_URL === 'http://127.0.0.1:8091/api';
  if (mapPilot && workerPilot) return <View style={styles.container}>
    <View style={styles.toolbar}><Text style={styles.title} typographyRole="heading">آزمون متخصص | سفارش شبیه‌سازی‌شده، بدون سرور</Text>
      <Pressable accessibilityRole="button" onPress={() => { endMapWorkerPilot(); setWorkerPilot(false); }}><Text style={styles.exit} typographyRole="preserve">بازگشت به آزمون مشتری</Text></Pressable>
    </View>
    <MapWorkerPilot onReturn={() => { endMapWorkerPilot(); setWorkerPilot(false); }} />
  </View>;
  return (
    <View style={[styles.container, w && workerStyles.container]}>
      <View style={[styles.toolbar, w && workerStyles.toolbar]}>
        <Text style={[styles.title, w && workerStyles.title]} typographyRole="heading">حالت پیش‌نمایش | {role === 'worker' ? 'متخصص' : 'مشتری'}</Text>
        <Pressable onPress={onExit} accessibilityRole="button">
          <Text style={[styles.exit, w && workerStyles.exit]} typographyRole="preserve">خروج از پیش‌نمایش</Text>
        </Pressable>
        {/* D-76: تب‌های وضعیت فقط برای پیش‌نمایش مشتری؛ متخصص با حالت پیش‌فرض «در انتظار» می‌ماند. */}
        {mapPilot && <Pressable accessibilityRole="button" onPress={() => { setPilotForWorker(false); setPilotOpen(true); }}><Text style={styles.exit} typographyRole="preserve">آزمون مستقیم نقشه تهران (بدون فرم رزرو)</Text></Pressable>}
        {mapPilot && <Pressable testID="map-worker-pilot-start" accessibilityRole="button" onPress={() => {
          if (pilotPoint) {
            if (beginMapWorkerPilot(pilotPoint, pilotAddress)) setWorkerPilot(true);
          } else {
            setPilotForWorker(true);
            setPilotOpen(true);
          }
        }} style={styles.pilotWorkerButton}><Text style={styles.pilotWorkerText} typographyRole="preserve">آزمون پنل متخصص با همین نقطه</Text></Pressable>}
        {mapPilot && pilotPoint && <View style={styles.pilotResult} accessibilityLiveRegion="polite">
          <Text style={styles.pilotResultText} typographyRole="paragraph">نقطه آزمایشی تأیید شد. {sameSelectedLocation(pilotPoint, DEFAULT_MAP_CENTER) ? 'نقطه اولیه بدون تغییر است.' : 'نقطه جدید انتخاب شد.'}</Text>
          <Text style={styles.pilotResultText} typographyRole="paragraph">برای مشاهده همان نقطه، دوباره آزمون مستقیم نقشه را باز کنید. فقط تا پایان این پیش‌نمایش حفظ می‌شود.</Text>
          <Text style={styles.pilotCoordinates} typographyRole="preserve">{pilotPoint.latitude.toFixed(7)} , {pilotPoint.longitude.toFixed(7)}</Text>
          <TextInput value={pilotAddress} onChangeText={setPilotAddress} maxLength={300} placeholder="نشانی آزمایشی (اختیاری؛ اطلاعات شخصی وارد نکنید)" placeholderTextColor="#64748b" style={styles.pilotAddress} />

        </View>}
        {!w ? (
        <ScrollView horizontal contentContainerStyle={styles.scenarios}>
          {scenarios.map(([key, label]) => (
            <Pressable key={key} accessibilityRole="button"
              onPress={() => { setPreviewScenario(key); setSelected(key); setRevision((v) => v + 1); }}
              style={[styles.chip, selected === key && styles.active]}>
              <Text style={[styles.chipText, selected === key && styles.activeText]} typographyRole="preserve">{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        ) : null}
      </View>
      <View style={styles.app}>{renderApp(revision)}</View>
      {mapPilot && pilotOpen && <BookingMapPicker initial={pilotPoint ?? DEFAULT_MAP_CENTER} onClose={() => { setPilotForWorker(false); setPilotOpen(false); }} onConfirm={point => {
        const valid = normalizeSelectedLocation(point);
        if (!valid) return;
        if (!sameSelectedLocation(valid, pilotPoint)) setPilotAddress('');
        setPilotPoint(valid);
        setPilotOpen(false);
        if (pilotForWorker && beginMapWorkerPilot(valid, sameSelectedLocation(valid, pilotPoint) ? pilotAddress : "")) setWorkerPilot(true);
        setPilotForWorker(false);
      }} />}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  toolbar: { paddingTop: 8, paddingHorizontal: 10, paddingBottom: 6, backgroundColor: '#102b43', gap: 7 },
  title: { color: '#fff', fontWeight: '800', textAlign: 'center', fontSize: 13 },
  exit: { color: '#f8d78b', textAlign: 'right', textDecorationLine: 'underline', fontSize: 12 },
  pilotWorkerButton: { backgroundColor: "#d8f6f1", padding: 9, borderRadius: 8 },
  pilotWorkerText: { color: "#075e54", textAlign: "center", fontSize: 14, fontWeight: "800" },
  pilotResult: { backgroundColor: '#e6f4f2', padding: 8, borderRadius: 8, gap: 3 },
  pilotResultText: { color: '#075e54', textAlign: 'right', fontSize: 12, fontWeight: '700' },
  pilotCoordinates: { color: '#164a63', textAlign: 'center', fontSize: 12 },
  pilotAddress: { backgroundColor: '#fff', color: '#102b43', textAlign: 'right', padding: 6, borderRadius: 6, fontSize: 12 },
  scenarios: { flexDirection: 'row-reverse', gap: 5, paddingBottom: 2 },
  chip: { borderRadius: 10, paddingVertical: 6, paddingHorizontal: 9, backgroundColor: '#304e63' },
  active: { backgroundColor: '#e3f6ff' },
  chipText: { color: '#fff', fontSize: 11 },
  activeText: { color: '#164a63', fontWeight: '800' },
  app: { flex: 1 },
});

// Light theme for the worker (specialist) app only; customer look unchanged.
const workerStyles = StyleSheet.create({
  container: { backgroundColor: colors.bg },
  toolbar: { backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border, ...shadowSm },
  title: { color: colors.text , textAlign: 'center'},
  exit: { color: colors.teal },
});
