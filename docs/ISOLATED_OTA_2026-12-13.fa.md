# نامزد OTA ایزوله — ۱۳ دسامبر ۲۰۲۶

- این شاخه فقط برای بازسازی دو APK آزمایشی موجود است؛ تغییرات پیکربندی ایزوله نباید در main یا PR56 ادغام شوند.
- مبنای کد اپ: 86e758dfef08723bcab69717016729039964f364؛ تغییرات محلی رابط آزمایشگاه قبلی (حالت isolated-test در App.customer/worker و SourceIdentityBadge) با حفظ نقش‌های تایپوگرافی منتقل شده‌اند. اصلاح سرور محلی در محل قبلی محفوظ است؛ در این شاخه سرور تغییر نکرد.
- شناسه‌های موجود com.paksho.customer.isolatedrelease و com.paksho.worker.isolatedrelease؛ شماره ساخت 3، نسخه 1.1.0-qa.3؛ کلید امضای قبلی QA، بدون حذف داده یا برنامه.
- کانال مستقل isolated-ota-20261213 در دو پروژه مجزای EAS؛ runtime مستقل 1.1.0-isolated-ota-20261213، بدون انتشار به staging/production. مقصد API فقط http://127.0.0.1:4000/api.
- در هر ساخت/خروجی OTA، PAKSHO_APP_VARIANT و EXPO_PUBLIC_APP_FLAVOR باید هر دو customer یا هر دو worker باشند؛ EXPO_PUBLIC_PAKSHO_ISOLATED_TEST=1 و EXPO_PUBLIC_API_URL=http://127.0.0.1:4000/api. app.config.js در صورت عدم تطابق متوقف می‌شود. ورودی OTA index.isolated.ts، ورودی APK همان entry اختصاصی هر نقش است.
- هیچ ادعای موفقیت OTA تا دریافت و مشاهدهٔ updateId روی گوشی وجود ندارد. فایل‌های قبلی و داده‌ها حفظ می‌شوند. پذیرش Release و انتشار عمومی در این مرحله انجام نمی‌شود.
- مرجع قبلی: https://github.com/antigravity1344-code/my-mobile-app/pull/56#issuecomment-7661469753
