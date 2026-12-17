# کنترل هویت پیش از پذیرش Release ایزوله

مرجع محصول این مرحله `7aecf46bd025873c81efc67c7cb7a89579ddcc6e` است. پیش از پذیرش باید مالک یا ناظر مجاز دو APK، باندل اجرایی هر نقش و محیط سرور را در یک پروندهٔ مستقل تأیید کند و SHA-256 خود پرونده را از مسیر تایید مستقل تحویل دهد. آرشیو تاریخی و OTA مشاهده‌شده در نشست قبلی، معیار تأیید نشست جاری نیستند.

برای پذیرش ایزوله، در ترمینال تعاملی دستگاه مجاز از این فرمان استفاده کنید:

```sh
node scripts/verify-isolated-reference.mjs approved.json TRUSTED_REFERENCE_SHA256 observed.json ADB_SERIAL customer-archive.json worker-archive.json
```

این فرمان APK نمی‌سازد، نصب نمی‌کند و برنامه یا سرور را راه نمی‌اندازد. پس از تطبیق پرونده‌ها، هنگام هر توقف، اپ همان نقش را به پیش‌زمینه بیاورید و جزئیات نشان نسخه را باز کنید. ابزار در همان لحظه مجوز ADB، هش APK نصب‌شده برای کاربر صفر و Activity فعال را می‌سنجد. از APK آرشیویِ هم‌هش نیز بسته، نسخه، گواهی امضا، Release و تنظیمات بومی runtime و کانال را می‌خواند. بررسی تکی `device-version.cjs verify release-isolated` صرفاً کنترل اولیهٔ فایل و دستگاه است. اجرای فرمان دو نقشی برای بررسی لازم است. در این نسخه تا فراهم‌شدن شاهد مستقیم درخواست هر نقش، فرمان عمداً پذیرش نهایی را مسدود می‌کند.

## قرارداد پرونده‌ها

| بخش | مرجع تأییدشده | شواهد مشاهده‌شده |
|---|---|---|
| ریشه | `kind: paksho-approved-isolated-v2`، `status: approved`، `code` با SHA کامل محصول | `kind: paksho-observed-isolated-v2`، `code` |
| `apps.customer` و `apps.worker` | `packageId`، `apkSha256`، `signerSha256`، `versionCode` و `versionName` رشته‌ای، به همراه فیلدهای زمان اجرا | `packageId`، `runtime`، `channel`، `api`، `bundleSource`، `bundleCommit` و `updateId` از همان نشست |
| `server` | `commit` کامل، `bind: 127.0.0.1:4005`، `sms: fake`، `mapAvailable: true`، `fixtureSha256`، `tariffSha256`، `tileManifestSha256` و `addressIndexSha256` | همان فیلدها از سرور ایزولهٔ همان نشست |
| `screens` | هش فایل‌های مرجع `customerBooking`، `customerMap`، `workerOrder`، `workerMap` و `workerDocuments` | هش تصاویر تطبیق‌داده‌شده در همان حالت تصویری کنترل‌شده |
| `checks` | — | شواهد `knownOrder`، `hostHttp`، `deviceHttp`، `customerAuthenticated`، `workerAuthenticated`، `customerMap`، `workerMap`، `gps` و `addressSearch` |

`bundleCommit` هر نقش باید با `code` برابر باشد. برای باندل داخل APK مقدار `bundleSource` برابر `embedded` و `updateId: null` است. برای OTA مقدار `bundleSource` برابر `ota` و updateId باید UUID تأییدشدهٔ همان باندل باشد. مسیر API باید `http://127.0.0.1:4000/api`، runtime برابر `1.1.0-isolated-ota-20261213` و کانال `isolated-ota-20261213` باشد.

ابزار نشان بازشدهٔ نسخه را بعد از کنترل APK و برنامهٔ فعال از خروجی مستقیم `adb -s … exec-out uiautomator dump /dev/tty` می‌خواند. شناسهٔ دستگاه با پاسخ مستقیم ADB، شناسهٔ بسته با گرهٔ نمایش، و SHA کامل و تمیزی باندل، runtime، کانال و Update ID با متن همان گره تطبیق داده می‌شوند. اگر نسخه قدیمی فقط SHA کوتاه یا جزئیات ناقص نمایش دهد، یا dump مستقیم پشتیبانی نشود، کنترل متوقف می‌شود. در حالت embedded مقدار مرجع Update ID طبق قرارداد null است.

روی همان میزبان ۴۰۰۵، کنترل قبل و بعد از بررسی دو اپ PID یکتای شنوندهٔ Loopback، HTTP 200 و SHA تمیز گزارش‌شده در `/admin` را می‌سنجد. این مشاهدهٔ فرایند اثبات هش داده‌های فعال یا مسیر واقعی درخواست‌های اپ نیست. نشان موجود API مصرف‌شده را نمایش نمی‌دهد. HTTP 200 میزبان، مسیر ADB Reverse، یا گزارش تاریخی Runner نیز درخواست احراز هویت‌شدهٔ هر نقش را به دستگاه و فرایند همین نشست متصل نمی‌کند. روش آینده باید یک مشاهدهٔ مستقیم و قابل انتساب به هر دو سوی همان درخواست فراهم کند. JSON، timestamp و شناسهٔ نشست واردشده نمی‌توانند جایگزین این شاهد شوند. تصاویر و داده هنوز نیازمند مشاهدهٔ مستقل از همین نشست هستند. هش‌ها برای تطبیق فایل‌اند و معیار عمومی تشخیص مشابهت تصویری نیستند. فایل‌های خصوصی، داده و توکن وارد Git نشوند.

Workflow `Release identity checks` آزمون کنترل را بدون ساخت یا گوشی اجرا می‌کند. این workflow تنظیمات branch protection را تغییر نمی‌دهد و جایگزین اجرای پذیرش روی دستگاه نیست.
