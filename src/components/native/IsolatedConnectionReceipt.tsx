import { useState } from 'react';
import { Button, TextInput, View } from 'react-native';
import { API_BASE_URL, apiFetch } from '../../api/apiClient';
import { previewActive } from './previewRuntime';
import { isApprovedIsolatedReceiptApi } from './isolatedConnectionTarget';
import { AppText } from '../../theme/AppText';

export function IsolatedConnectionReceipt({ role }: { role: 'customer' | 'worker' }) {
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [failed, setFailed] = useState(false);
  const enabled = isApprovedIsolatedReceiptApi(API_BASE_URL) && !previewActive();

  async function requestReceipt() {
    setReceipt('');
    setFailed(false);
    setBusy(true);
    try {
      const result = await apiFetch('/qa/connection-receipt', {
        headers: { 'X-Paksho-QA-Challenge': challenge },
      });
      const value = result?.receipt;
      if (result?.success !== true || value?.nonce !== challenge || value?.role !== role.toUpperCase() ||
          !Number.isSafeInteger(value?.pid) || value.pid < 1 || !/^[a-f0-9]{40}$/.test(value?.commit ?? '')) {
        setFailed(true);
        return;
      }
      setReceipt('PAKSHO-QA-RECEIPT ' + [value.nonce, value.role, value.pid, value.commit, API_BASE_URL].join(' '));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <TextInput accessibilityLabel="چالش بررسی اتصال ایزوله" value={challenge} editable={enabled && !busy}
        onChangeText={value => { setChallenge(value.trim()); setReceipt(''); setFailed(false); }}
        autoCapitalize="none" autoCorrect={false} maxLength={46} style={{ color: '#334155', textAlign: 'left', writingDirection: 'ltr' }} />
      <Button title="دریافت رسید اتصال ایزوله" disabled={!enabled || busy || !/^\d{13}\.[a-f0-9]{32}$/.test(challenge)}
        onPress={requestReceipt} />
      {failed ? <AppText typographyRole="preserve">رسید اتصال معتبر دریافت نشد.</AppText> : null}
      {receipt ? <AppText typographyRole="preserve" selectable>{receipt}</AppText> : null}
    </View>
  );
}
