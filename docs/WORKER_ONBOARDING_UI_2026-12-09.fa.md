# ثبت تکمیلی اصلاح رابط انتظار بررسی مدارک متخصص — ۹ دسامبر ۲۰۲۶

مرجع اجرایی: `src/components/native/WorkerOnboardingScreen.tsx`؛ صفحهٔ «مدارک شما در حال بررسی است».

## تغییرهای ثبت‌شده در GitHub

| کامیت | تغییر واقعی |
|---|---|
| [54ec3d1](https://github.com/antigravity1344-code/my-mobile-app/commit/54ec3d12c9c2b676f7ea7e3a0466f3d747b14b84) | استایل مستقل دکمهٔ «اصلاح یا تکمیل مدارک»؛ padding افقی ۲۰ و عمودی ۱۶، حداقل ارتفاع ۵۶، کشیدگی در عرض ظرف و فاصلهٔ بالای ۴. |
| [9598cc7](https://github.com/antigravity1344-code/my-mobile-app/commit/9598cc78dd8455bff910247c8931d324bde423b6) | افزودن فاصلهٔ پایین دکمه به ۲۰ واحد React Native. |
| [1d23b13](https://github.com/antigravity1344-code/my-mobile-app/commit/1d23b137d2927fb38189ab0c626a13f96aac883b) | افزایش فاصلهٔ پایین دکمه و کارت timeline به ۴۰. |
| [cecaefa](https://github.com/antigravity1344-code/my-mobile-app/commit/cecaefa0423ef5f9c79ca2efe8081e7c33092356) | بازگرداندن فاصلهٔ پایین کارت timeline به ۲۰؛ فاصلهٔ دکمه همچنان ۴۰. |

این چهار کامیت فقط همین فایل رابط را تغییر داده‌اند؛ منطق ارسال مدارک، مجوزها و سرور در آن‌ها تغییر نکرده است. مقدار نهایی فاصلهٔ پایین دکمه ۴۰ و کارت timeline ۲۰ است.

## شواهد آزمون و وضعیت تحویل

- مالک اصلاح فاصلهٔ داخل دکمه را تأیید کرد؛ تأیید دیداری مقدار نهایی فاصلهٔ بیرونی روی گوشی هنوز ثبت نشده است.
- دو آزمون `workerOnboardingSpacing.test.ts` و `workerOnboardingStatusCopy.test.ts` در مرحلهٔ کامیت 9598cc7 موفق شدند.
- در HEAD ثبت‌شده cecaefa، اجرای GitHub Actions برای Secret scan، Paksho UI safe integration و Release preflight موفق بود. Governance به دلیل نبود تغییر مستندات همراه تغییر runtime ناموفق بود، نه به علت شکست آزمون رابط. این سند ثبت تکمیلیِ واقعی تغییرات است؛ وضعیت اجرای تاریخی ناموفق را به موفق تبدیل نمی‌کند.
- [اجرای ناموفق Governance](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/48369782547)
- آزمون نهایی گوشی و ادامهٔ گردش احراز هویت با ایجنت اجرایی است. این اصلاح مستنداتی هیچ APK تازه، تغییر کد، تغییر سرور یا عملیات روی گوشی ایجاد نمی‌کند و پروژهٔ فروشگاه خارج از محدوده است.

## کنترل پیشگیرانه

طبق `docs/PROJECT_GOVERNANCE.fa.md` هر تغییر آیندهٔ runtime همراه مستندات مرتبط در Pull Request و با پنج کنترل اجباری ثبت شود. حفاظت main نباید غیرفعال شود.
