# شواهد نامزد مرجع کد پاکشو

نامزد کد: `7aecf46bd025873c81efc67c7cb7a89579ddcc6e`. این نامزد برای بازبینی است و موارد باز زیر مانع تأیید کامل آن‌اند.

[مقایسه با main](https://github.com/antigravity1344-code/my-mobile-app/compare/6be559a51875704974258746cfec9a935e526b6e...7aecf46bd025873c81efc67c7cb7a89579ddcc6e) · [مقایسه با QA](https://github.com/antigravity1344-code/my-mobile-app/compare/a2a43e74c9dda3664c689d1b9e14fd8c4b49db52...7aecf46bd025873c81efc67c7cb7a89579ddcc6e) · [مبنای تعیین تکلیف](https://github.com/antigravity1344-code/my-mobile-app/issues/13#issuecomment-7783772191)

| اصلاح و صفحه | مبدأ | main | شاخهٔ تجمیع | شاهد کد در نامزد |
|---|---|---|---|---|
| تایپوگرافی معنایی فارسی، تفکیک عنوان و متن | #56، 86e758d | نقش‌های معنایی در صفحات بررسی‌شده وجود ندارند | حفظ شده در صفحات بررسی‌شده؛ ممیزی همهٔ صفحات باز | [src/theme/typography.ts:25](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/theme/typography.ts#L25) استثناهای LTR و justify؛ [src/components/native/WorkerOnboardingScreen.tsx:491](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerOnboardingScreen.tsx#L491) نقش paragraph و [src/components/native/NativeWorkerPortal.tsx:399](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/NativeWorkerPortal.tsx#L399) نقش heading |
| جهت ورودی شبا در تنظیمات بانکی | #54 | ورودی با style عمومی | حفظ شده | [src/components/native/WorkerBankDetailsScreen.tsx:104](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerBankDetailsScreen.tsx#L104) راهنمای IR و ۲۴ رقم؛ [src/components/native/WorkerBankDetailsScreen.tsx:125](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerBankDetailsScreen.tsx#L125) چپ‌چین و LTR |
| راهنمای شبا در احراز هویت | شاخهٔ QA، #54 مرتبط با ورودی بانکی | متن حاضر | حفظ شده | [src/components/native/WorkerOnboardingScreen.tsx:491](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerOnboardingScreen.tsx#L491) تفکیک احراز هویت و تسویه |
| فاصلهٔ ساعات واقعی کار در سفارش متخصص | 2590fb8 | فاصله حاضر | حفظ شده | [src/components/native/NativeWorkerPortal.tsx:399](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/NativeWorkerPortal.tsx#L399) فیلد و عنوان؛ [src/components/native/NativeWorkerPortal.tsx:649](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/NativeWorkerPortal.tsx#L649) فاصله بالا ۱۲ و پایین ۴ |
| تلاش مجدد و بازیابی موقعیت نقشه | 27e21b4، 5dc4141 | کنترل تلاش مجدد حاضر | حفظ شده در نقشه؛ مسیر تعویض آدرس باز | [src/components/booking/BookingMapPicker.tsx:99](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/booking/BookingMapPicker.tsx#L99) تلاش مجدد؛ [src/components/booking/BookingMapPicker.tsx:137](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/booking/BookingMapPicker.tsx#L137) بازگشت به مرکز تهران |
| تنظیمات راه‌اندازی نقشه | اجرای 49888530236 | کد نیازمند فعال‌سازی | باز | [server/orderLocation.js:66](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/server/orderLocation.js#L66) کنترل فعال‌سازی؛ نامزد به‌تنهایی تنظیم Launcher را ترمیم نمی‌کند |
| دادهٔ آزمون نقشه و سفارش | اجرای 49886737637 | خارج از Git | باز | نسخهٔ اصل ۴۰۰۵ شاهد سفارش و شارژ است؛ کپی بازسازی‌شده آن‌ها را ندارد |
| تاریخ تولد متخصص | d4d3d65، 4fca778 و patch محلی | فرمت پایه و صفحه‌کلید عددی | حفظ شده در کد | [src/components/native/WorkerOnboardingScreen.tsx:382](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerOnboardingScreen.tsx#L382) حذف محدودیت صفحه‌کلید عددی؛ [src/features/worker/formatBirthDateInput.ts:5](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/features/worker/formatBirthDateInput.ts#L5) پشتیبانی از اسلش تایپی و ماه یک‌رقمی |
| تعویض مدارک متخصص | #39، 7218e4b | مسیر مدارک موجود است | حفظ شده در UI؛ وضعیت بازبینی سمت سرور باز | [src/components/native/WorkerOnboardingScreen.tsx:325](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerOnboardingScreen.tsx#L325) راهنمای تعویض؛ [src/components/native/WorkerOnboardingScreen.tsx:396](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/src/components/native/WorkerOnboardingScreen.tsx#L396) نمایش وضعیت و انتخاب تصویر |
| ثبت اولیه و راه‌اندازی مجدد قرارداد | #53 و patch محلی | نسخهٔ قدیمی | بازیابی شد | [server/workerCompliance.js:288](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/server/workerCompliance.js#L288) درج اتمیک فقط در جدول خالی؛ ۸ آزمون قبلاً روی همین کد پاس شد |
| سیاست تحویل و Runner | main، 6be559a | موجود | بازیابی شد | [AGENTS.md:73](https://github.com/antigravity1344-code/my-mobile-app/blob/7aecf46bd025873c81efc67c7cb7a89579ddcc6e/AGENTS.md#L73) بخش اختصاصی main |
 
## تصمیم پیشنهادی PRها

| PR | تصمیم |
|---|---|
| #53 | تغییر متمرکز قرارداد در 3f64028 ثبت شد |
| #54 | جهت شبا در کد نهایی حاضر است؛ ادغام دوباره لازم نیست |
| #56 | رفتار صفحات جدول حفظ شده؛ ممیزی کامل سایر صفحات باز است |
| #55 | تغییر مؤثر Expo را با runtime، package و تنظیم isolated مقایسه کن؛ فایل‌های محلی .expo را وارد نکن |
| #57 | کنترل و ثبت هویت دستگاه را جداگانه ادغام کن؛ هش آرشیو متخصص با دستگاه اختلاف دارد |
| #37، #46، #51 | فقط بندها و کنترل‌هایی که معادل معتبر ندارند جداگانه منتقل شوند |
| #52، #58 | انتقال انتخابی اسناد و شواهد پس از تعیین اعتبار؛ ادغام کامل شاخه پیشنهاد نمی‌شود |

بخش تاریخ تولد و شرط ثبت قرارداد از patch محلی در رفتار کد نامزد پوشش داده شده‌اند. تغییرات سند OTA و تطبیق دقیق آزمون‌های محلی با آزمون‌های شاخه باز مانده‌اند. هفت کامیت ابری `ae786a7`، `721805e`، `d5ccf00`، `8f8c35c`، `cc0d453`، `041c658` و `5d634da` در دسترس نبودند و شواهد کافی برای نسبت‌دادن رفتار مشخص به آن‌ها فراهم نیست.
