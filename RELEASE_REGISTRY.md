# دفتر مرکزی شناسنامه نسخه‌های پاک‌شو
مرجع مشترک مالک، ناظر و تمام ایجنت‌ها. ثبت نسخه به معنی پذیرش، مجوز نصب یا انتشار نیست. تاریخچه حفظ شود.
[مرکز نظارت](docs/README.md) | [سیاست انتشار](docs/RELEASE_POLICY.fa.md) | [پذیرش](FINAL_RELEASE_CHECKLIST.md)

## وضعیت واقعی ۱۳ دسامبر ۲۰۲۶ — پیش از نصب QA3
چهار APK مشاهده‌شده، همگی 1.1.0 / versionCode 2. هش نصب‌شده با آرشیو تطبیق دارد. پروفایل دیگر Android در دسترس نبود.
| نقش | Package ID | SHA-256 نصب‌شده | تصمیم |
|---|---|---|---|
| مشتری اصلی | com.paksho.customer | 80a5fa7804b21db84d8e5ccfd088a295a4fa8c67d741b0fc1b8e0c010562963a | حفظ |
| متخصص اصلی | com.paksho.worker | 8b7d32f470e93cc4633ce7578a64ce5e47ee9068618b3b2cbba2ca49edc91ccb | حفظ |
| مشتری آزمایشی | com.paksho.customer.isolatedrelease | a0c265f6598395df0bf2e43c965736eca4c2d4f605a3049377083f9ead90174d | فقط ارتقا با مجوز |
| متخصص آزمایشی | com.paksho.worker.isolatedrelease | e198b7c94a70e09bf04d1fd4e8363c139269fd37e468c9782a44d7674ff2b553 | فقط ارتقا با مجوز |

اصلی: API ثبت‌شده https://pakshu.ir/api، امضا 7e94c34a8750c4c55cb1dc3ffa73ca44b9f54145ef18bd9dfdc444a9f29d0ba9، منشأ گزارش‌شده e618569b15749319be36cdd6d64e5f4ef0c067db؛ پذیرش و API نشست جاری جداگانه بررسی شود. آزمایشی قدیمی: OTA غیرفعال، پایه ea6ee3e78acc37b497421ec6f814650767b49ba0 با تغییرات ثبت‌نشده؛ SHA دقیق باندل از پایه به‌تنهایی اثبات نمی‌شود.

## QA3 OTA — ساخته و اعتبارسنجی باینری، نصب نشده
- [کامیت پاک 3c37a8f4464bbb7cd10a7811293e10d3f02c4f5f](https://github.com/antigravity1344-code/my-mobile-app/commit/3c37a8f4464bbb7cd10a7811293e10d3f02c4f5f)، شاخه test/isolated-ota-20261213؛ وارد main نشود.
- Release، versionName 1.1.0-qa.3، versionCode 3؛ همان دو شناسه آزمایشی. API ثبت‌شده http://127.0.0.1:4000/api، OTA فعال، کانال isolated-ota-20261213، runtime 1.1.0-isolated-ota-20261213.
- [مرجع مستقل مشتری](docs/release-registry/qa3-customer.json) و [متخصص](docs/release-registry/qa3-worker.json): هش، امضا، کامیت، API و پروژه OTA مستقل هر نقش.
- آرشیو خارج مخزن: Paksho-Diagnostics/isolated-ota-20261213/short-path-attempt؛ فایل‌های paksho-customer-isolated-ota-qa3-release.apk و paksho-worker-isolated-ota-qa3-release.apk. نسخه پشتیبان مستقل دوم هنوز تأیید نشده.
- record هر دو APK واقعی موفق؛ نصب، باندل اجرایی و API نشست و دریافت OTA هنوز آزموده نشده. هیچ Update منتشر نشده است. نشان QA3 شناسه کامل Update را نمایش نمی‌دهد؛ شاهد مستقل لازم است.

## دروازه اجباری
۱. پیش از آزمون، ناظر مرجع مستقل و SHA-256 آن را از کامیت ثابت GitHub تعیین کند؛ ساخت مرجع از APK دلخواه ممنوع. شناسنامه آرشیو کنار APK و مرجع مستقل جدا باشد.
۲. نصب فقط پس از مجوز مالک؛ فقط ارتقای بسته‌های آزمایشی با install -r --user 0، بدون حذف، پاک‌کردن داده یا تغییر بسته اصلی. APK جدید مجوز جداگانه می‌خواهد.
۳. پس از بازکردن بسته دقیق، کنترل فقط‌خواندنی اجرا شود:
```text
node scripts/device-version.cjs record release-isolated-ota ROLE APK FULL_SHA http://127.0.0.1:4000/api PROVENANCE
node scripts/device-version.cjs verify release-isolated-ota ROLE SERIAL ARCHIVE_RECORD INDEPENDENT_REFERENCE TRUSTED_REFERENCE_SHA256
```
ROLE: customer یا worker. خروجی record کنار APK؛ هش مرجع از ناظر. کنترل در صورت مغایرت باینری، امضا، شناسه، نسخه، API ثبت‌شده، OTA، مرجع یا برنامه فعال متوقف می‌شود. خروجی موفق فقط باینری و foreground را اثبات می‌کند.
۴. ناظر مستقل نشان اجرای همان نشست (نقش، SHA کامل و clean)، runtime/channel، embedded یا downloaded، Update ID واقعی در آزمون OTA و API واقعی را ثبت کند. فقدان شاهد یا مغایرت یعنی توقف پذیرش؛ نام و آیکون و هش APK به‌تنهایی کافی نیستند.
۵. ثبت تاریخ، نقش، هش APK، SHA باندل، Update ID یا embedded، API واقعی، شواهد، نتیجه و ناظر در FINAL_RELEASE_CHECKLIST.md. عدم تطابق یعنی رد. آزمون قبلی به نسخه جدید تعمیم داده نشود.
۶. GitHub Actions کنترل‌های رگرسیون را اجرا می‌کند، نه آزمون واقعی گوشی. ناظر نتیجه بدون شاهد را نپذیرد؛ حفاظت main دور زده نشود.
