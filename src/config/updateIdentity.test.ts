import { describe, expect, it } from 'vitest';
import { describeUpdateIdentity, type UpdateIdentity } from './updateIdentity';

const downloaded: UpdateIdentity = {
  isEnabled: true,
  isEmbeddedLaunch: false,
  updateId: '01234567-89ab-cdef-0123-456789abcdef',
  runtimeVersion: '1.1.0-isolated',
  channel: 'isolated-test',
  createdAt: new Date('2026-12-14T07:48:25Z'),
};

describe('update identity display', () => {
  it('identifies the downloaded update, channel and runtime', () => {
    const text = describeUpdateIdentity(downloaded);
    expect(text).toContain('به‌روزرسانی دریافت‌شده');
    expect(text).toContain(downloaded.updateId);
    expect(text).toContain('1.1.0-isolated');
    expect(text).toContain('isolated-test');
  });

  it('distinguishes an embedded launch and does not invent a missing id', () => {
    const text = describeUpdateIdentity({ ...downloaded, isEmbeddedLaunch: true, updateId: null, createdAt: null });
    expect(text).toContain('نسخهٔ داخل APK');
    expect(text).toContain('شناسهٔ به‌روزرسانی: نامشخص');
    expect(text).toContain('آخرین به‌روزرسانی: نامشخص');
  });

  it('does not present a stale update id when OTA is disabled', () => {
    const text = describeUpdateIdentity({ ...downloaded, isEnabled: false });
    expect(text).toContain('OTA: فعال نیست');
    expect(text).not.toContain(downloaded.updateId);
  });
});
