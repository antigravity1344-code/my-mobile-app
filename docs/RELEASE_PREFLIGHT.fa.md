# کنترل اجرایی پیش از Release — وظیفه ۳۲
کنترل اولیه: node --test scripts/release-preflight.test.mjs از ریشه مخزن.
در محیط CI برای هر نقش PAKSHO_APP_VARIANT و EXPO_PUBLIC_APP_FLAVOR برابر همان نقش، PAKSHO_UPDATE_CHANNEL=staging و EXPO_PUBLIC_API_URL=https://paksho-ci.invalid/api و EXPO_NO_DOTENV=1 تعیین شود. node scripts/release-preflight.mjs --diagnostic اجرا شود. مقصد invalid عمداً غیرقابل استفاده است؛ هیچ اتصال عملیاتی انجام نشود.
پیش از نامزد production، با مجوز مالک، نقش و کانال production و مقصد https://pakshu.ir/api صریحاً تعیین و node scripts/release-preflight.mjs بدون diagnostic اجرا شود. مقصد staging واقعی دیگر نیازمند بررسی و تصویب جداست؛ این کنترل فقط مقصد تولید یا مقصد غیرقابل اتصال CI را می‌پذیرد.
گردش Release preflight هر دو entry واقعی را با export:embed و dev=false/minify=true در پوشه موقت بررسی می‌کند. این آزمون APK، Hermes bytecode، manifest ادغام‌شده، امضا یا عملکرد دستگاه را تأیید نمی‌کند.
تغییر JS: آزمون واحد و bundle تولید، بدون APK در هر اصلاح. تغییر native/runtime/manifest: نامزد APK با مجوز مالک. تغییر سرور: آزمون سازگاری API و رگرسیون سرور. OTA فقط مطابق سیاست موجود.
کنترل فعلی استاتیک است؛ تطبیق manifest نهایی، امضا، کانال واقعی و SHA-256 و پذیرش همان APK روی دو گوشی طبق RELEASE_POLICY.fa.md باقی است. نتیجه CI پیش‌نیاز فنی است، نه مجوز انتشار.
برای اجباری شدن، مالک باید پس از موفقیت CI هر دو check Release preflight (no APK) و آزمون‌های رگرسیون و امنیت و governance را در ruleset شاخه main الزامی کند. تغییر کنترل‌ها باید بازبینی مستقل داشته باشد. تا فعال شدن حفاظت، این گردش کار به تنهایی مانع push مستقیم نیست.
