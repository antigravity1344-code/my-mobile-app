export interface UpdateIdentity {
  isEnabled: boolean;
  isEmbeddedLaunch: boolean;
  updateId: string | null;
  runtimeVersion: string | null;
  channel: string | null;
  createdAt: Date | null;
}

export function describeUpdateIdentity(update: UpdateIdentity): string {
  if (!update.isEnabled) return 'OTA: فعال نیست؛ نسخهٔ داخل APK اجرا شده است.';
  return `OTA: ${update.isEmbeddedLaunch ? 'نسخهٔ داخل APK' : 'به‌روزرسانی دریافت‌شده'}\n` +
    `شناسهٔ به‌روزرسانی: ${update.updateId || 'نامشخص'}\n` +
    `نسخهٔ پایه: ${update.runtimeVersion || 'نامشخص'}\n` +
    `کانال: ${update.channel || 'بدون کانال'}\n` +
    `آخرین به‌روزرسانی: ${update.createdAt ? update.createdAt.toLocaleString('fa-IR') : 'نامشخص'}`;
}
