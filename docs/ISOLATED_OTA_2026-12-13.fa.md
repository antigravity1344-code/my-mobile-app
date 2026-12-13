# نامزد OTA ایزوله — ۱۳ دسامبر ۲۰۲۶

- این شاخه فقط برای بازسازی دو APK آزمایشی موجود است؛ تغییرات پیکربندی ایزوله نباید در main یا PR56 ادغام شوند.
- مبنای کد اپ: 86e758dfef08723bcab69717016729039964f364؛ تغییرات محلی رابط آزمایشگاه قبلی (حالت isolated-test در App.customer/worker و SourceIdentityBadge) با حفظ نقش‌های تایپوگرافی منتقل شده‌اند. اصلاح سرور محلی در محل قبلی محفوظ است؛ در این شاخه سرور تغییر نکرد.
- شناسه‌های موجود com.paksho.customer.isolatedrelease و com.paksho.worker.isolatedrelease؛ شماره ساخت 3، نسخه 1.1.0-qa.3؛ کلید امضای قبلی QA، بدون حذف داده یا برنامه.
- کانال مستقل isolated-ota-20261213 در دو پروژه مجزای EAS؛ runtime مستقل 1.1.0-isolated-ota-20261213، بدون انتشار به staging/production. مقصد API فقط http://127.0.0.1:4000/api.
- در هر ساخت/خروجی OTA، PAKSHO_APP_VARIANT و EXPO_PUBLIC_APP_FLAVOR باید هر دو customer یا هر دو worker باشند؛ EXPO_PUBLIC_PAKSHO_ISOLATED_TEST=1 و EXPO_PUBLIC_API_URL=http://127.0.0.1:4000/api. app.config.js در صورت عدم تطابق متوقف می‌شود. ورودی OTA index.isolated.ts، ورودی APK همان entry اختصاصی هر نقش است.
- هیچ ادعای موفقیت OTA تا دریافت و مشاهدهٔ updateId روی گوشی وجود ندارد. فایل‌های قبلی و داده‌ها حفظ می‌شوند. پذیرش Release و انتشار عمومی در این مرحله انجام نمی‌شود.
- مرجع قبلی: https://github.com/antigravity1344-code/my-mobile-app/pull/56#issuecomment-7661469753

## ثبت رخداد تعرفه — ۱۳ دسامبر ۲۰۲۶

- آزمون سفارش مشتری در staging ایزوله دوباره پیام «تعرفه این خدمت هنوز تعیین نشده است» را نشان داد؛ بنابراین اشکال واقعی و قابل تکرار است.
- علت: APK و OTA کد اپ را منتقل می‌کنند، اما تعرفهٔ عددی در بک‌اند و خارج از APK نگهداری می‌شود. بک‌اند علاوه بر `PAKSHO_TARIFF_FILE` به فایل زنجیرهٔ انتشار `tariff.json.publication.jsonl` نیز نیاز دارد؛ انتقال فقط JSON باعث رد شدن تعرفه با وضعیت `TARIFF_INVALID` می‌شد.
- منبع فعال سرور اصلی با احتیاط فقط خوانده شد: `/var/lib/paksho/tariff.json` و فایل همراه آن؛ revision=5 و SHA-256 فایل تعرفه `eea8bfbda40217c1262f5e680288f61981c53927517f1651c0f6481f77188217`.
- برای staging فقط، دو فایل در `C:\PKOTA\staging-data\` قرار گرفتند: `tariff.rev5.json` و `tariff.rev5.json.publication.jsonl`. فایل SQLite تست قبل از راه‌اندازی مجدد در `C:\PKOTA\staging-data\sqlite-backup\` نگه‌داری شد؛ production تغییر نکرد.
- پس از بارگذاری کامل زنجیره، `GET /api/services/enabled` با HTTP 200 هفت قاعدهٔ قیمت‌گذاری را برگرداند و quote ناشناس برای `office_company_cleaning` با quantity=1 موفق شد: total=280000، tariffVersionId=`market-rates-2026-11-19`.
- راه‌اندازی مجدد بک‌اند staging نشست ورود ذخیره‌شدهٔ گوشی را منقضی کرد؛ این اثر محیط تست است و برای ادامهٔ آزمون UI باید در همان اپ ایزوله دوباره وارد شد. تا پیش از آن، صحت لایهٔ تعرفه با API تأیید شده است.

## راهنمای ورود تاریخ تولد متخصص

- قالب‌بندی عددی و درج خودکار اسلش از قبل در کد وجود داشت. متن راهنمای فیلد در نسخهٔ ایزولهٔ متخصص اضافه شد. آزمون هدفمند قالب تاریخ (۱۰ مورد) و بررسی TypeScript موفق بودند. آزمون روی گوشی در انتظار نسخهٔ ایزوله است.

- برای کنترل شناسنامه و نصب APK متخصص ایزوله، مرحلهٔ `release-isolated` به `scripts/device-version.cjs` اضافه شد. این مرحله شناسهٔ متخصص ایزوله، حالت Release، کانال اختصاصی و API محلی را کنترل می‌کند. هر ۱۶ آزمون ابزار گذشت.
