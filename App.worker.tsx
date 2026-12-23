import { useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { reloadApp } from './src/components/native/reloadApp';
import { beginPreview, endPreview, beginPreviewShutdown, previewAvailable } from './src/components/native/previewRuntime';
import { RealUiPreview } from './src/components/native/RealUiPreview';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { WorkerBookingProvider } from './src/context/WorkerBookingContext';
import { ProfileProvider } from './src/features/profile';
import { CleanersProvider } from './src/features/cleaners';
import { NativeWorkerApp } from './src/components/native/NativeWorkerApp';
import { SourceIdentityBadge } from './src/components/native/SourceIdentityBadge';
import { AppText as Text } from './src/theme/AppText';

function ProductionApp({ onPreviewExit }: { onPreviewExit?: () => void } = {}) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <WorkerBookingProvider>
      {/* Provider سفارش‌های مشتری عمداً اینجا نیست: هیچ صفحه متخصص از آن استفاده نمی‌کند و توکن/کاربر مشتری را می‌خواند. */}
      <ProfileProvider>
        <CleanersProvider>
          <NativeWorkerApp onPreviewExit={onPreviewExit} />
        </CleanersProvider>
      </ProfileProvider>
    </WorkerBookingProvider>
    </SafeAreaProvider>
  );
}

/** Preview mounts the real UI behind isolated storage/network. Reload clears the sandbox before real login. */
export default function App() {
  const [mode, setMode] = useState<'select' | 'real' | 'preview'>('select');
  const isolatedTest = process.env.EXPO_PUBLIC_PAKSHO_ISOLATED_TEST === '1';
  const canPreview = !isolatedTest && previewAvailable();
  const renderContent = () => {
    if (!canPreview) return <ProductionApp />;
    if (mode === 'preview') return <RealUiPreview role="worker" onExit={() => { beginPreviewShutdown(); reloadApp(); }} renderApp={(revision) => <ProductionApp key={revision} onPreviewExit={() => { beginPreviewShutdown(); reloadApp(); }} />} />;
    if (mode === 'real') return <ProductionApp />;
    return (
      <View style={previewStyle.container}>
        <Text style={previewStyle.title} typographyRole="heading">پاکشو — متخصص</Text>
        <Text style={previewStyle.note} typographyRole="paragraph">نسخه توسعه | حالت پیش‌نمایش کاملاً آزمایشی</Text>
        <Pressable style={previewStyle.button} onPress={() => { beginPreview('worker'); setMode('preview'); }}>
          <Text style={previewStyle.buttonText} typographyRole="preserve">ورود به پیش‌نمایش بدون پیامک</Text>
        </Pressable>
        <Pressable style={previewStyle.button} onPress={() => { endPreview(); setMode('real'); }}>
          <Text style={previewStyle.buttonText} typographyRole="preserve">ورود واقعی با پیامک</Text>
        </Pressable>
      </View>
    );
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{renderContent()}</View>
      <SourceIdentityBadge role="worker" mode={isolatedTest ? 'isolated-test' : canPreview ? mode : 'real'} />
    </View>
  );
}
const previewStyle = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#102b43', justifyContent: 'center', padding: 24, gap: 20 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800', textAlign: 'center' },
  note: { color: '#f8d78b', fontSize: 13, textAlign: 'center' },
  button: { backgroundColor: '#087caf', padding: 17, minHeight: 52, borderRadius: 14, justifyContent: 'center' },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700', textAlign: 'center' },
});
