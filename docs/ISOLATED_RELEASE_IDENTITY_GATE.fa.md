# کنترل هویت پیش از پذیرش Release ایزوله

`7aecf46bd025873c81efc67c7cb7a89579ddcc6e` مرجع محصول پیش از افزودن رسید است. برای آزمون رسید، مرجع تأییدشده باید SHA واقعی باندل‌های دارای این تغییر را ثبت کند. پیش از پذیرش باید مالک یا ناظر مجاز دو APK، باندل اجرایی هر نقش و محیط سرور را در یک پروندهٔ مستقل تأیید کند و SHA-256 خود پرونده را از مسیر تایید مستقل تحویل دهد. آرشیو تاریخی و OTA مشاهده‌شده در نشست قبلی، معیار تأیید نشست جاری نیستند.

برای پذیرش ایزوله، در ترمینال تعاملی دستگاه مجاز از این فرمان استفاده کنید:

```sh
node scripts/verify-isolated-reference.mjs approved.json TRUSTED_REFERENCE_SHA256 observed.json ADB_SERIAL customer-archive.json worker-archive.json
```

این فرمان APK نمی‌سازد، نصب نمی‌کند و برنامه یا سرور را راه نمی‌اندازد. پس از تطبیق پرونده‌ها، هنگام هر توقف، اپ همان نقش را به پیش‌زمینه بیاورید و جزئیات نشان نسخه را باز کنید. ابزار در همان لحظه مجوز ADB، هش APK نصب‌شده برای کاربر صفر و Activity فعال را می‌سنجد. از APK آرشیویِ هم‌هش نیز بسته، نسخه، گواهی امضا، Release و تنظیمات بومی runtime و کانال را می‌خواند. بررسی تکی `device-version.cjs verify release-isolated` صرفاً کنترل اولیهٔ فایل و دستگاه است. اجرای فرمان دو نقشی برای بررسی لازم است. کنترل فقط پس از تطبیق رسید زندهٔ هر دو نقش موفق می‌شود.

## قرارداد پرونده‌ها

| بخش | مرجع تأییدشده | شواهد مشاهده‌شده |
|---|---|---|
| ریشه | `kind: paksho-approved-isolated-v2`، `status: approved`، `code` با SHA کامل محصول | `kind: paksho-observed-isolated-v2`، `code` |
| `apps.customer` و `apps.worker` | `packageId`، `apkSha256`، `signerSha256`، `versionCode` و `versionName` رشته‌ای، به همراه فیلدهای زمان اجرا | `packageId`، `runtime`، `channel`، `api`، `bundleSource`، `bundleCommit` و `updateId` از همان نشست |
| `server` | `commit` کامل، `bind: 127.0.0.1:4005`، `sms: fake`، `mapAvailable: true`، `fixtureSha256`، `tariffSha256`، `tileManifestSha256` و `addressIndexSha256` | همان فیلدها از سرور ایزولهٔ همان نشست |
| `screens` | هش فایل‌های مرجع `customerBooking`، `customerMap`، `workerOrder`، `workerMap` و `workerDocuments` | هش تصاویر تطبیق‌داده‌شده در همان حالت تصویری کنترل‌شده |
| `checks` | — | شواهد `knownOrder`، `hostHttp`، `deviceHttp`، `customerMap`، `workerMap`، `gps` و `addressSearch` |

`bundleCommit` هر نقش باید با `code` برابر باشد. برای باندل داخل APK مقدار `bundleSource` برابر `embedded` و `updateId: null` است. برای OTA مقدار `bundleSource` برابر `ota` و updateId باید UUID تأییدشدهٔ همان باندل باشد. مسیر API باید `http://127.0.0.1:4000/api`، runtime برابر `1.1.0-isolated-ota-20261213` و کانال `isolated-ota-20261213` باشد.

ابزار نشان بازشدهٔ نسخه را بعد از کنترل APK و برنامهٔ فعال از خروجی مستقیم `adb -s … exec-out uiautomator dump /dev/tty` می‌خواند. شناسهٔ دستگاه با پاسخ مستقیم ADB، شناسهٔ بسته با گرهٔ نمایش، و SHA کامل و تمیزی باندل، runtime، کانال و Update ID با متن همان گره تطبیق داده می‌شوند. اگر نسخه قدیمی فقط SHA کوتاه یا جزئیات ناقص نمایش دهد، یا dump مستقیم پشتیبانی نشود، کنترل متوقف می‌شود. در حالت embedded مقدار مرجع Update ID طبق قرارداد null است.

روی همان میزبان ۴۰۰۵، کنترل قبل و بعد از بررسی دو اپ PID یکتای شنوندهٔ Loopback، HTTP 200 و SHA تمیز گزارش‌شده در `/admin` را می‌سنجد. این مشاهدهٔ فرایند اثبات هش داده‌های فعال نیست. برای هر نقش، کنترل پس از راستی‌آزمایی APK و برنامهٔ پیش‌زمینه، چالش تصادفی با اعتبار دو دقیقه‌ای تولید می‌کند. اپ ایزوله چالش را با نشست موجود به `GET /api/qa/connection-receipt` می‌فرستد و رسید کمینه را در همان صفحه نشان می‌دهد. سرور فقط پس از `requireUser` برای نقش مشتری یا متخصص رسید می‌دهد و چالش موفق را تا انقضا یک‌بارمصرف می‌کند. کنترل در همان dump نشان، چالش، نقش، PID، SHA سرور و API را با نشست جاری می‌سنجد. JSON، timestamp و شناسهٔ نشست واردشده نمی‌توانند جایگزین این شاهد شوند. تصاویر و داده هنوز نیازمند مشاهدهٔ مستقل از همین نشست هستند.

برای اجرای مجاز بعدی، فقط سرور میزبان ایزوله با `PAKSHO_ISOLATED_CONNECTION_RECEIPT=1`، `NODE_ENV=development`، `PAKSHO_SMS_MODE=fake`، `PAKSHO_BIND_HOST=127.0.0.1` و `PORT=4005` این مسیر را دارد. اپ باید API ایزولهٔ `http://127.0.0.1:4000/api` و نشان آزمون ایزوله را داشته باشد. تنها چالش، نقش، PID و SHA سرور در رسید سرور قرار دارند؛ توکن و اطلاعات حساب در رسید یا لاگ آزمون ثبت نمی‌شوند. این کنترل روی باندل قدیمی فاقد UI رسید پاس نخواهد شد. هش‌ها برای تطبیق فایل‌اند و معیار عمومی تشخیص مشابهت تصویری نیستند. فایل‌های خصوصی، داده و توکن وارد Git نشوند.

Workflow `Release identity checks` آزمون کنترل را بدون ساخت یا گوشی اجرا می‌کند. این workflow تنظیمات branch protection را تغییر نمی‌دهد و جایگزین اجرای پذیرش روی دستگاه نیست.

## پروفایل آزمایشی HTTPS برای مقصد مصوب staging — ۲۷ دسامبر ۲۰۲۶

مسیر تاریخی بالا، از جمله API `http://127.0.0.1:4000/api`، شناسه‌های `*.isolatedrelease` و نامزد ثابت `0aa04be`، بدون تغییر می‌ماند. کنترل production همچنان فقط `https://pakshu.ir/api` را می‌پذیرد.

برای نسخهٔ آزمایشی گوشی با هویت جاری `com.paksho.customer` و `com.paksho.worker`، کانال `staging` و مقصد مصوب `https://staging.pakshu.ir/api`، مرجع جداگانه با `kind: paksho-approved-isolated-staging-v1` لازم است. مقدار خام API باید عیناً همین HTTPS باشد. HTTP، loopback، production، اسلش پایانی و میزبان دیگر رد می‌شوند. `device-version.cjs` در مرحلهٔ `release-staging` همین مقصد را الزام می‌کند و مرحلهٔ `release-isolated` را به loopback تاریخی مقید نگه می‌دارد.

رسید اتصال در اپ فقط وقتی فعال است که `EXPO_PUBLIC_API_URL` یکی از دو مقدار دقیق loopback تاریخی یا HTTPS مصوب staging باشد. سرور رسید همچنان bind روی `127.0.0.1:4005`، پیامک ساختگی و احراز نقش را حفظ می‌کند. `/admin` روی ورودی عمومی staging خوانده نمی‌شود.

احراز زندهٔ این پروفایل PID، زمان شروع فرایند، SHA تمیز سرور، inode/FD/namespace فایل SQLite مستقل زیر `/var/lib/paksho-staging/`، نبود دسترسی فایل/شبکهٔ production و نبود کلید واقعی را **فقط از خروجی خواندنی SSH** با هدف `user@host` جمع‌آوری می‌کند. در ابتدا و انتهای هر مرحلهٔ `start-staging` و `finish-staging` یک چالش تصادفی ۲۵۶ بیتی تازه صادر می‌شود؛ میزبان باید JSONی برگرداند که `evidenceChallenge` و `challengeProof` متناظر با همان چالش و فیلدهای زنده را داشته باشد — تغییر صرف `capturedAt` در فایل محلی کافی نیست و مسیر JSON استاتیک پذیرفته نمی‌شود. پس از هر checkpoint، PID/start-time/SHA/namespace یا هویت SQLite باید با checkpoint قبلی یکسان بماند؛ در غیر این صورت پذیرش رد می‌شود. اسکریپت راه‌دور در `stagingHostEvidenceRemoteBash` ارسال می‌شود؛ اجرای واقعی روی سرور در مخزن تست نشده و در این نوبت انجام نمی‌شود. رسید تازهٔ هر نقش، یکسانی start/finish و تطابق APK/باندل حفظ می‌شود.

`finish-staging` همان شواهد عملکردی دروازهٔ تاریخی را می‌خواهد: چک‌لیست live، هش‌های fixture/tariff/tile/address، نقشه و هش اسکرین‌شات‌ها (`kind: paksho-observed-isolated-staging-v1`). تطبیق اتصال و رسید به‌تنهایی پذیرش نهایی نیست.

در اپ، حالت isolated-test فقط URL خام مصوب را نگه می‌دارد و `apiFetch` با `redirect: 'error'` می‌زند. این در Vitest پوشش داده شده است؛ اثبات اینکه همهٔ مسیرهای React Native همان سیاست redirect را رعایت می‌کنند، بدون آزمون عملی روی دستگاه یا تغییر native هنوز **NOT VERIFIED** است.

```sh
node scripts/verify-isolated-reference.mjs start-staging approved.json TRUSTED_SHA SERIAL customer.json worker.json session.json staging-deployment-evidence.json staging-ssh-user@host
node scripts/verify-isolated-reference.mjs finish-staging approved.json TRUSTED_SHA SERIAL customer.json worker.json session.json SESSION_SHA observed.json staging-deployment-evidence.json staging-ssh-user@host
```

فایل `staging-deployment-evidence.json` در هر دو مرحله اجباری است و SHA-256 آن باید در `server.stagingDeploymentEvidenceSha256` مرجع تأییدشده ثبت شده باشد. این شاهد استقرار باید `pid`، `instance` (هویت نمونهٔ سرویس شامل زمان شروع) و `capturedAt` معتبر و غیرآینده داشته باشد و PID و instance آن با شاهد زندهٔ همان checkpoint برابر باشد؛ شاهد بازمانده از پیش از restart، شاهد بدون زمان معتبر یا شاهد متعلق به سرویس دیگر رد می‌شود.

این پروفایل APK نمی‌سازد، سرور را تغییر نمی‌دهد و وجود DNS/TLS را به‌تنهایی اثبات نمی‌کند. تا تصویب کامل، ساخت APK متوقف است.


## مسیر مرجع ثابت و مستقل از OTA — ۱۸ دسامبر
برای نامزد ثابت 0aa04be1d1e0ce0e800e929475d8995fa72f4d31، مرجع مستقل و SHA آن را از مالک دریافت کنید. هر دو نقش باید embedded و updateId=null باشند؛ کامیت سرور نیز دقیقاً همان نامزد باشد. برای پیش‌بررسی فقط‌خواندنی فایل‌های immutable:
```sh
node scripts/verify-isolated-reference.mjs preflight-reference approved.json TRUSTED_SHA snapshot.sqlite tariff.json tiles-manifest.json address-index
node scripts/verify-isolated-reference.mjs start-reference approved.json TRUSTED_SHA SERIAL customer.json worker.json session.json snapshot.sqlite tariff.json tiles-manifest.json address-index
node scripts/verify-isolated-reference.mjs finish-reference approved.json TRUSTED_SHA SERIAL customer.json worker.json session.json SESSION_SHA observed.json snapshot.sqlite tariff.json tiles-manifest.json address-index
```
پیش‌بررسی چهار هش منبع و سلامت SQLite را می‌سنجد، نه هویت DB بازشده در فرایند ۴۰۰۵؛ شروع واقعی سرور از checkout مستقل و اتصال DB کپی به PID همچنان باید جداگانه اثبات شود. گیت start فقط مجوز آغاز آزمون هویت/عملکرد است؛ پذیرش نهایی با finish و شواهد واقعی. فایل‌های ورودی نباید DB عملیاتی یا پوشه checkout محلی حفظ‌شده باشند. APK فعلی فاقد باندل embedded نامزد است؛ این کنترل مجوز ساخت، نصب یا انتشار نمی‌دهد.


## دروازه مسیر ساخت ثابت و پذیرش امضاشده — ۱۸ دسامبر
`scripts/build-fixed-reference.mjs check <detached-checkout> <role>` فقط هویت واقعی Git، remote، SHA ثابت، detached و clean بودن و بایت‌های همه فایل‌های tracked را بررسی می‌کند. checkout باید مستقل (نه PKOTA)، تازه و core.autocrlf=false باشد. `build <checkout> <role> <signed-permit.json> <signature-file>` فقط با امضای Ed25519 مالک روی plan دقیق نقش، nonce و زمان انقضا، و checkout تأییدشده وارد npm ci و Gradle Release می‌شود؛ نقش، API ایزوله، کانال و task ثابت هستند. خروجی هش‌دار «unaccepted» است، نه مجوز انتشار.
کلید عمومی مالک هنوز ثبت نشده و مقدار null عمداً هر build و پذیرش reference را رد می‌کند. مالک باید فقط کلید عمومی را در تغییر جداگانه و قابل بازبینی ثبت کند؛ کلید خصوصی خارج از Runner/Git می‌ماند. گیت start-reference/finish-reference همچنین buildAttestation امضاشده مالک برای هر دو APK، SHA امضا و buildPermitSha256 را در همان مرجع مستقل الزام می‌کند. مسیر تاریخی start/finish اجازه پذیرش نامزد ثابت را ندارد؛ preflight-reference صرفاً خواندنی باقی مانده.
این ابزار در مسیر مجاز ساخت و پذیرش اعمال شده است؛ هنوز ساخت واقعی، صحت APK نهایی، حفاظت کلید/شاخه و اجبار بیرونی GitHub آزموده نشده‌اند. نسخه اولیه 0aa04be بومی OTA را فعال دارد؛ کنترل runtime فقط embedded را قبول می‌کند و خاموش کردن OTA در APK مستلزم تغییر Native با مجوز و مرجع کد جدید است. دسترسی مستقیم به Gradle قدیمی یا ویرایش ابزار توسط دارنده مجوز write، تحت حفاظت GitHub/کنترل دسترسی مالک باید جداگانه محدود شود. فایل key/permit خصوصی، APK و داده وارد Git نشوند. 
