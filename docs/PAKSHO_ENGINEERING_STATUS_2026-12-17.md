# وضعیت مرکزی مهندسی پاکشو — ۱۷ دسامبر ۲۰۲۶

مرجع محصول `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`؛ مرجع ابزار `03c09d72e38dc1d10a0d3a38618447e2a863518b`. مبنا: [گزارش زیرساخت 2e49ce7](https://github.com/antigravity1344-code/laptop-control/commit/2e49ce7ebb8aef4d0b3cce2dc6b5a50386ef79c0)، [Issue #13](https://github.com/antigravity1344-code/my-mobile-app/issues/13)، [جدول تعیین تکلیف](PAKSHO_BRANCH_DISPOSITION_2026-12-17.md).

| محور | شاهد و وضعیت |
|---|---|
| ۱ | Scheduler fixture مدیریتی: schedulerVerified=true؛ گزارش مالک direct=False, seconds=299.947, 3 deduplicated objects, Pending records: 4. پرونده public-batch.json چهار رکورد و SHA256 19e5e411284b6218cfa3b7ba1901d9a5a9ec1be1809d6da42d2c72d82f52cfb7. قبول fixture؛ نه نصب تولیدی. |
| ۲ | Runner موجود LENOVO-YOGA370؛ اجرای بدون ورود هنوز تأیید نشده، نیاز به Administrator برای service همان Runner؛ LENOVO-CENTRAL دست نخورده. |
| ۳ | آزمون آفلاین/انتقال قبلی و fixture قبول، نصب واقعی task و انتقال گزارش جدید هنوز باز. |
| ۴ | دستور فعالیت در AGENTS.md ثبت؛ اجرای واقعی محلی پس از نصب task قابل بررسی. |
| ۵ | Restart انجام نشده، فقط با هماهنگی مالک. |
| ۶ | #37 سیاست احراز محیط بازیابی؛ #51 قالب گزارش و validator و trigger روی PR تجمیع؛ الزام Branch Protection هنوز باز؛ #55 تصمیم سفید native حفظ؛ #57 دفتر مرجع و ابزار جدید جایگزین سابق. |
| ۷ | #46 #52 #53 #54 #56 #58 با استناد به جدول پیشین بسته، بدون merge. |
| ۸ | ۲۱ شاخه آرشیوی با SHA برابر ایجاد و بررسی شدند؛ سه backup قبلی و همه اصل‌ها حفظ شدند؛ دو ref ثابت نامزد/ابزار ایجاد شدند. |
| ۹ | دو SHA ثابت، تغییرات این مرحله فقط حکمرانی و اسناد. |
| ۱۰ | CI موجود، lockfile، SHA/signature gate و Release policy به‌کار گرفته شد؛ حفاظت main گزارش‌شده ولی تنظیم ریز 403؛ integration فاقد protection. |
| ۱۱ | از workflow و ابزارهای موجود استفاده شد؛ وابستگی جدید ندارد. |
| ۱۲ | trigger PR تجمیع برای governance, UI regression و Release preflight و checkout merge SHA؛ validator گزارش. الزام GitHub Required Checks هنوز نیازمند مالک و اجرای CI PR است. |
| ۱۳ | شواهد بررسی کد پیشین و ۳۹ آزمون هویت محفوظ؛ رگرسیون تصویری روی گوشی، baseline مورد تأیید مالک و GPS واقعی باز؛ موفقیت کد به منزله قبول تصویر نیست. |
| ۱۴ | سیاست build once/test same/publish same موجود؛ گیت هش و امضا و live identity موجود؛ ساخت/پذیرش باینری 0aa04be و اثبات تحویل همان فایل باز. |

## راه‌انداز مرجع و نقاط توقف
گیت واحد موجود `scripts/verify-isolated-reference.mjs start` سپس `finish` طبق [راهنما](ISOLATED_RELEASE_IDENTITY_GATE.fa.md) است. این ابزار در 03c09d7 از APK embedded با updateId=null هم پشتیبانی می‌کند، اما APKهای فعلی embedded قدیمی‌اند؛ 0aa04be بدون OTA در آن‌ها اثبات نشده است. این گیت launch سرور/DB را خودکار انجام نمی‌دهد. reference SHA مستقل، شناسنامه آرشیو، باندل فعال، رسید تازهٔ هر نقش، PID و server commit باید تطبیق داشته باشند. پس از تعیین تکلیف و مجوز ساخت، نامزد embedded مستقل از OTA با همان gate آزموده شود. برای DB snapshot، هویت فایل، سلامت SQLite، تنظیمات، API و fixture باید پیش از start از مسیر Launcher موجود تأیید و به نشست وصل شوند. این قسمت هنوز راه‌انداز یکپارچه و آزموده‌شده نیست. تست‌های ساختگی قبلی ۳۹ مورد، از جمله APK/OTA/PID نامنطبق، شواهد منقضی و مرجع نامعتبر، حفظ شده‌اند؛ آزمون منفی واقعی روی دستگاه انجام نشده.

## آرشیو
| شاخه اصلی | ref بازیابی | SHA |
|---|---|---|
| agent/d60-phone-lab-login | archive/20261217/agent/d60-phone-lab-login | `6055565c9e6079583eeefbe07aff1064decbfd57` |
| codex/sofa-forms-app | archive/20261217/codex/sofa-forms-app | `1cd417500b94434195a4754f23fac9d84c67e9e4` |
| codex/tier-exemption-e2e | archive/20261217/codex/tier-exemption-e2e | `a3ee58724bfc35dd27a120a7690ffc67eb4b77fa` |
| cursor/worker-monthly-income-41a6 | archive/20261217/cursor/worker-monthly-income-41a6 | `be77ace5800143922bd0c4cd829130223393e2e8` |
| docs/central-runner-handover-20261215 | archive/20261217/docs/central-runner-handover-20261215 | `4265d1a3d28c468af213cf20bb93040b5e5bd5cd` |
| docs/isolated-release-handoff-2026-12-13 | archive/20261217/docs/isolated-release-handoff-2026-12-13 | `087b0e8e271a82bb54c92ee4341ae7f1d390f3be` |
| docs/isolated-release-qa-20261212 | archive/20261217/docs/isolated-release-qa-20261212 | `bc3fb9f5af00773b413ce1cddf6d53168cd05dea` |
| docs/pr39-final-release-checklist | archive/20261217/docs/pr39-final-release-checklist | `3478b7961306cc39034f275f8bc40916d52cae88` |
| docs/single-execution-handoff-20261210 | archive/20261217/docs/single-execution-handoff-20261210 | `0f69b3dd2ba0cc3dda478c39164e6e8410b6f240` |
| fix/expo-config-preflight-20261212 | archive/20261217/fix/expo-config-preflight-20261212 | `5bd22f7af3682efeffcd864ea801ed7d21a2699b` |
| fix/global-persian-typography-20261212 | archive/20261217/fix/global-persian-typography-20261212 | `86e758dfef08723bcab69717016729039964f364` |
| fix/sheba-input-ltr-20261212 | archive/20261217/fix/sheba-input-ltr-20261212 | `5c328948f9b964396aa127fef76d7714f0908b1c` |
| fix/ui-polish-20261212 | archive/20261217/fix/ui-polish-20261212 | `ea6ee3e78acc37b497421ec6f814650767b49ba0` |
| fix/worker-contract-restart-seed-20261212 | archive/20261217/fix/worker-contract-restart-seed-20261212 | `4ce044516d2041fa4e560976f4dc9f1041ffda5c` |
| governance/independent-diagnosis-20261212 | archive/20261217/governance/independent-diagnosis-20261212 | `558ce6091a6fbd1e7a406d8617b58016a3303d72` |
| governance/version-identity-20261213 | archive/20261217/governance/version-identity-20261213 | `15e6f118a11e1817eff212e68369f4de979b0478` |
| panel-motakhasesin-light-theme | archive/20261217/panel-motakhasesin-light-theme | `dab9c3208d27a8d3768d79def3b14bbe2a40d956` |
| policy/environment-identity | archive/20261217/policy/environment-identity | `6d5c14f91968cd7c6711e79bfdab12ae05e4dd30` |
| security/final-dependencies-2cc28dd | archive/20261217/security/final-dependencies-2cc28dd | `7d35a4c2dd28206266caaf84f7182951ac293e66` |
| test/isolated-ota-20261213 | archive/20261217/test/isolated-ota-20261213 | `a2a43e74c9dda3664c689d1b9e14fd8c4b49db52` |
| test/release-preflight-32-final | archive/20261217/test/release-preflight-32-final | `db47adcb9e1f00f6c4c01e15752cd6d96e93e60a` |
| محصول | archive/20261217/reference-product-0aa04be | `0aa04be1d1e0ce0e800e929475d8995fa72f4d31` |
| ابزار | archive/20261217/reference-gate-03c09d7 | `03c09d72e38dc1d10a0d3a38618447e2a863518b` |

## ثبت تحویل
دستور: تکمیل زیرساخت، تجمیع، CI و راه‌انداز مرجع. کار: ثبت fixture، بستن PRهای تاریخی، آرشیو، بازیابی سیاست‌ها و اتصال CI. checkout C:\PKOTA بدون تغییر، APK/OTA/سرور عملیاتی/Shop دست نخورده‌اند. نقطه ادامه: نصب واقعی journal و تأیید delivery، خدمت Windows همان Runner، اولین Restart با هماهنگی، Required Checks، اجرای CI و راه‌انداز snapshot قابل انتساب. هیچ مجوز انتشار از این گزارش حاصل نمی‌شود.

آزمون محلی این مرحله: هر سه YAML با js-yaml موجود در node_modules فقط‌خواندنی parse شدند و trigger PR تجمیع تأیید شد؛ اجرای validator روی PR و CI هنوز تأیید نشده‌اند.


## ۱۸ دسامبر — ادامه ثبت‌شده
- محور ۲–۳: مالک نصب Task واقعی S4U و Running را گزارش کرد؛ مسیر Archive در میزبان وجود دارد. اجرای واقعی [50166518545](https://github.com/antigravity1344-code/laptop-control/actions/runs/50166518545/job/154703064218) به Task و آرشیو دسترسی یافت ولی قبل از upload با `No consecutive five-minute records in pending queue` رد شد. علت دقیق هنوز باز؛ نتیجه LastTaskResult و نام/زمان snapshotهای اخیر لازم است. هیچ queue ACK انجام نشد. سرویس Runner و Restart همچنان باز.
- محور ۶ و ۱۲: PR #51 باز؛ protection تغییر نکرده و الزام Required Checks تأیید نشده. 
- محور ۹، ۱۳، ۱۴: نامزد و ابزار پایه همان SHAهای ثابت‌اند؛ کنترل تکمیلی در همین شاخه، نه تغییر محصول. مسیر preflight-reference SHA مستقل، باندل embedded ثابت، سرور هم‌کامیت، چهار فایل منابع و SQLite quick_check را می‌سنجد؛ start-reference و finish-reference آن را به دروازهٔ زنده موجود وصل می‌کنند. هشت آزمون هدفمند جدید روی Node 24.18.0 موفق؛ old commit، wrong server، wrong package، OTA، مرجع draft، منبع تغییرکرده و sidecar نامعتبر رد شدند. هنوز انتساب DB فعال به PID و راه‌اندازی خودکار سرور اثبات نشده؛ آزمون گوشی، baseline تصویری و ساخت APK انجام نشد. فایل APK فعلی باندل نامزد را ندارد. هیچ Release/OTA منتشر نشد. 
- نقطه توقف: دریافت خروجی Scheduler و سرویس از مالک، سپس رفع خطای واقعی delivery و تکمیل #51؛ پذیرش Release منوط به شواهد کامل و اجازه ساخت جداگانه است.


### شواهد قطعی بعدی — ۱۸ دسامبر
- **محور ۳:** اجرای [50167401106 / 154706170909](https://github.com/antigravity1344-code/laptop-control/actions/runs/50167401106/job/154706170909) در Task نصب‌شده: دو snapshot در 21:52:36.143Z و 21:57:36.160Z (300.017s)، Scheduler result=0، Missed=0، سه snapshot pending؛ پس از ثبت event `event-3701d442-99a9-44e3-bb98-9b469a1cbd8f` چهار رکورد pending. [Artifact 17168527882](https://github.com/antigravity1344-code/laptop-control/actions/runs/50167401106/artifacts/17168527882)، 598 bytes، ZIP SHA256 `84e1b4758cbef98c4db17850955fe6c7eecec8cb9d55bc228d9775b5e0ee1bf3`؛ upload و ACK موفق. آزمون واقعی ثبت فعالیت و تحویل پیش از merge تأیید شد. اجرای دائمی schedule روی default branch پس از PR #1 و آزمون service/restart هنوز باز.
- **محور ۱/۴:** شاهد ثبت آزمون واقعی در سامانه با event ID بالا و انتقال مجاز؛ امکان ثبت مستقیم از sandbox به آرشیو خصوصی وجود ندارد؛ وضعیت توقف در این سند و Issue #13 ثبت می‌شود.
- **محور ۱۰–۱۳:** `553142217263ffdde3fbf33d2087b82edfe30b82` ابزار تکمیلی reference-only؛ [Release identity 50167224201](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/50167224201) 47/47، [Secret scan 50167224152](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/50167224152) success. Branch protection برای private طبق [GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) نیاز به Pro/Team/Enterprise دارد؛ پلن واقعی نامعلوم، #51 باز. در صورت عدم امکان، کنترل مالک بر merge و بازخوانی check روی SHA دقیق جایگزین عملی است، نه حفاظت اجباری برابر.
- **نقطه توقف جدید:** دریافت وضعیت سرویس موجود از Administrator؛ تنظیم همان registration رسمی پس از پایان job، آزمون بازیابی و Restart با هماهنگی؛ سپس PR #1. راه‌انداز کامل سرور/DB و پذیرش تصویری هنوز باز؛ ساخت APK یا OTA انجام نشده.


## ۱۸ دسامبر — الزام مسیر ساخت ثابت
- Runner: خروجی Administrator نشان داد هیچ Windows Service از خانواده actions.runner وجود ندارد، دو listener فعال در C:\project-runners-central (5128) و C:\central-runner (4240) هستند. ثبت دوم همان LENOVO-YOGA370 laptop-control، آخرین job deliver موفق و worker فعال مشاهده نشد. تبدیل رسمی service نیاز به removal/re-registration token مالک دارد؛ بدون ایجاد Runner تکراری یا تغییر LENOVO-CENTRAL. هنوز Restart انجام نشده و PR #1 باز است.
- ابزار ساخت: مسیر build-fixed-reference به Gradle Release با SHA ثابت، checkout detached/pristine، بررسی بایت tracked، plan ثابت نقش و مجوز امضاشده Ed25519 وصل شده؛ build output فقط unaccepted. کلید عمومی مالک ثبت نشده و build جدید عمداً بسته است. پذیرش نامزد ثابت فقط مسیر reference با buildAttestation امضاشده هر دو APK را قبول می‌کند؛ legacy CLI رد می‌شود. پنج آزمون جدید Node24 روی میزبان موفق؛ امضای مخدوش، مجوز منقضی/نقش اشتباه، کامیت نادرست، خروجی نامنطبق و دورزدن legacy رد شدند. هیچ Gradle build یا APK تولید نشد؛ تست boundary قبل از build است، نه آزمون واقعی بسته نهایی. 
- protection/PR #51: هنوز امکان تنظیم Required Checks از اتصال موجود اثبات نشده؛ کلید عمومی و workflow روی شاخه محافظت‌شده و دسترسی امضا باید تحت اختیار مستقل مالک باشد. اجرای مستقیم Gradle روی checkout تاریخی ممکن است، ولی مسیر جدید بدون attestation نمی‌پذیرد. هیچ ادعای غیرقابل دور زدن مطلق نیست.
- launcher و regression: هویت DB فعال متصل به PID همچنان شاهد مستقل لازم دارد. pinned APK دارای OTA auto-load است؛ gate فقط embedded را می‌پذیرد، اما ممانعت سمت خود اپ/سرور از همه درخواست‌های نسخه اشتباه به تغییر محصول و مجوز جداگانه نیاز دارد. نامزد 0aa04be تغییر نکرد. تصاویر مورد تأیید و آزمون گوشی باز.

## ۲۲ دسامبر ۲۰۲۶ — بازیابی، نسخه مرجع، پشتیبان و ثبت پنج‌دقیقه‌ای
مرجع محصول `0aa04be1d1e0ce0e800e929475d8995fa72f4d31` تغییر نکرد. کد محصول تغییر نکرد. APK ساخته نشد. OTA و فروشگاه بررسی نشدند. `C:\PKOTA` و پشتیبان‌ها حذف نشدند.

### تعیین تکلیف مسیر
| نقش | مسیر | وضعیت احرازشده |
|---|---|---|
| پوشه تاریخی آسیب‌دیده | `C:\PKOTA` | `.git` به worktree مفقود `PAKSHO_TEST_ONLY_20261211` اشاره می‌کند؛ Git: `fatal: not a git repository: (NULL)` |
| مخزن مستقل بازیابی‌شده | `C:\Users\King-PC\Documents\Codex\paksho-pkota-independent-20261222` | HEAD `91656f6bb3d01795b2e1bae4b2abd93f4b90f92c`؛ شش فایل محتوایی محلی به‌علاوه CRLF دو اسکریپت؛ `staging-data/` و `verification/` ثبت‌نشده |
| محیط مستقل نسخه مرجع | `C:\Users\King-PC\Documents\Codex\paksho-0aa04be-verify-20261222` | detached تمیز `0aa04be` |
| محیط مناسب ادامه توسعه (ثبت ۲۲ دسامبر؛ وضعیت جاری در بخش ۲۳ دسامبر پایین سند) | `C:\Users\King-PC\AppData\Local\PakshoRecovery\candidate-0aa04be` | detached تمیز `0aa04be`؛ origin گیت‌هاب |

`C:\Users\King-PC\Desktop\my-mobile-app` روی `main` کهنه و dirty است. `C:\Users\King-PC\my-mobile-app` روی شاخه آرشیوی است. هیچ‌کدام مرجع یا ادامه توسعه نیستند.

### پشتیبان
- درخت خصوصی: `C:\Users\King-PC\Documents\Codex\paksho-pkota-protect-20261222\tree`
- بسته: `C:\Users\King-PC\Documents\Codex\2026-12-16\new-chat-5\paksho-recovery-backup\pkota.bundle`
- دفتر وقایع محلی: `C:\Users\King-PC\Documents\Codex\paksho-recovery-event-log-20261222.fa.md`

### آزمون‌های ثبت‌شده همین بازیابی
- هویت `0aa04be` در checkout مرجع تأیید شد.
- آزمون متمرکز درخت محلی: تاریخ تولد ۱۱/۱۱، قرارداد ۸/۸.
- آزمون متمرکز درخت مرجع: تاریخ تولد ۱۵/۱۵، قرارداد ۸/۸.
- درخت محلی نسبت به محصول سه اصلاح کم دارد: ماه یک‌رقمی/اسلش جایگزین، درج اتمیک قرارداد، یادداشت بعدی سند OTA.

### ثبت پنج‌دقیقه‌ای
وضعیت جاری پس از retarget مالک در بخش «احراز ثبت پس از retarget مالک» پایین همین سند است. پیش از retarget، همان وظیفه `C:\PKOTA` را می‌خواند و آخرین snapshot واقعی `2026-12-21T09-50Z` در ۲۱ دسامبر ۲۰۲۶ ساعت ۱۳:۲۲:۳۸ تهران بود. LastTaskResult=0 در آن دوره موفقیت ثبت نبود.

نقطه ادامه: پذیرش Release از این گزارش حاصل نمی‌شود.

### محیط کاری یکتا و قواعد احراز هویت نسخه (۲۲ دسامبر ۲۰۲۶)
`C:\Users\King-PC\AppData\Local\PakshoRecovery\candidate-0aa04be` تنها محیط توسعه مجاز فعلی است. این جمله ثبت ۲۲ دسامبر است؛ از ۲۳ دسامبر آن پوشه snapshot تاریخی است و مسیر جاری در بخش پایانی همین سند آمده است. احراز با خود Git: HEAD `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`، tree `e943950bd4f6e61df600f6fca4dcabc9b8f0068f`، parent `6dfa541333573bd401247bd428beee3623c91101` (برابر مرجع محصول)؛ `.git` یک پوشه واقعی محلی، `--is-inside-work-tree=true`، `git worktree list` آن را worktree مستقل خودش نشان می‌دهد (به والد مفقود وصل نیست)، origin گیت‌هاب `antigravity1344-code/my-mobile-app`، درخت تمیز، بدون `core.worktree`.

قواعد احراز هویت نسخه (لازم‌الاجرا پیش از هر ساخت/نصب/تحویل):
- نام شاخه، آیکون، یا نصب موفق اثبات نسخه نیست؛ فقط زنجیره SHA + مسیر + درخت تمیز + remote رسمی.
- محیط کاری باید HEAD برابر `0aa04be`، درخت تمیز، و remote رسمی `antigravity1344-code/my-mobile-app` داشته باشد.
- `C:\PKOTA` هدف توسعه یا capture نیست؛ ابزارها آن را fail-closed رد می‌کنند.
- درخت مرجع `91656f6` و درخت verify محیط توسعه نیستند؛ سه اصلاح محصول در `91656f6` نیست و وارد نامزد نمی‌شود.

### retarget آماده و علت شکست PowerShell در CI (۲۲ دسامبر ۲۰۲۶)
تنظیمات وظیفه زنده به `C:\Users\King-PC\Documents\Codex\paksho-journal-task-backup-20261222.xml` پشتیبان شد (هنوز `capture "C:\PKOTA"`). این نشست غیرelevated است، پس `Set-ScheduledTask` خطای `Access is denied, HRESULT 0x80070005` می‌دهد و وظیفه تغییر نکرد؛ همان گیت دسترسی قبلی. اسکریپت بازبینی‌شده `scripts/Retarget-PakshoJournal.ps1` (مخزن laptop-control) فقط مسیر capture همان وظیفه را به candidate می‌برد، fail-closed است و وظیفه موازی نمی‌سازد؛ مالک یک‌بار elevated اجرا می‌کند.

علت شکست CI: گام‌های `shell: powershell` بدنه را در یک `.ps1` موقت می‌نوشتند و ExecutionPolicy (Restricted) ماشین بارگذاری آن را رد می‌کرد (`PSSecurityException`). راهکار محدود: چهار گام verify اکنون `shell: powershell -NoProfile -ExecutionPolicy Bypass -File "{0}"` دارند که فقط برای همان پردازهٔ فرزند bypass می‌کند. هیچ سیاست امنیتی ماشین/کاربر/سرویس تغییر نکرد. تأیید زنده: گام «parse PowerShell» که قبلاً شکست می‌خورد اکنون success است.

### احراز ثبت پس از retarget مالک (۲۲ دسامبر ۲۰۲۶، ۲۱:۳۲–۲۱:۳۷ تهران)
مالک همان وظیفه `Paksho-Activity-Journal-5min` را retarget کرد. capture اکنون `candidate-0aa04be` را می‌خواند. دو snapshot متوالی واقعی:
- `2026-12-22T18-00Z` در `2026-12-22T18:02:37.664Z` (۲۱:۳۲:۳۷ تهران)، HEAD `0aa04be`، درخت تمیز.
- `2026-12-22T18-05Z` در `2026-12-22T18:07:36.866Z` (۲۱:۳۷:۳۶ تهران)، همان HEAD.
فاصله **۲۹۹٫۲۰۲ ثانیه**. شمار snapshot از ۹۹۸ به ۱۰۰۰ رسید. شیء diff خالی با هش منطبق سالم است.
بازیابی: snapshot تازه در clone موقت مستقل candidate با خروج ۰ و HEAD/tree بدون تغییر. snapshot تاریخی `2026-12-21T09-50Z` در clone موقت `91656f6` شش فایل tracked محلی را برگرداند. مخزن‌های مبدأ دست نخوردند.
هویت مرجع دوباره کنترل شد: HEAD `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`، tree `e943950bd4f6e61df600f6fca4dcabc9b8f0068f`، parent `6dfa541333573bd401247bd428beee3623c91101`. checkout کم‌عمق است؛ هویت با زنجیره SHA است نه نام شاخه.
خطوط بالاتر که هنوز capture روی `C:\PKOTA` را ثبت کرده‌اند وضعیت پیش از retarget هستند.

## ۲۳ دسامبر ۲۰۲۶ — تعیین تکلیف پوشه‌ها
مسیر واحد توسعه همان `candidate-0aa04be` ماند. هویت زنده: HEAD `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`، tree `e943950bd4f6e61df600f6fca4dcabc9b8f0068f`، درخت تمیز. journal در `2026-12-23T01-15Z` همین هویت را ثبت کرد. پوشه‌های قدیمی، وابستگی workerهای Cursor، worktreeهای وابسته و اطلاعات منحصربه‌فرد بررسی شد. چهار کامیت دسکتاپ روی GitHub نیست و در آرشیو خصوصی bundle شد. هیچ پوشه‌ای منتقل یا حذف نشد. طرح آرشیو: `docs/FOLDER_DISPOSITION_2026-12-23.fa.md`. این بند ثبت همان روز پیش از تثبیت مسیر یکپارچه‌سازی است. وضعیت جاری در بخش بعد است.

## ۲۳ دسامبر ۲۰۲۶ — مسیر جاری، ثبت وقایع، شاخه‌ها و تأیید GitHub

شواهد ۲۲ دسامبر و بند پوشه‌های بالا حفظ شده‌اند. آن‌ها وضعیت همان زمان را می‌گویند، نه مسیر جاری را.

### مسیر
- snapshot تاریخی محفوظ: `C:\Users\King-PC\AppData\Local\PakshoRecovery\candidate-0aa04be` روی detached تمیز `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`. checkout احراز `C:\Users\King-PC\Documents\Codex\paksho-0aa04be-verify-20261222` نیز روی همان SHA تمیز است. این دو مسیر توسعه نیستند.
- checkout یکپارچه‌سازی احرازشده: `C:\Users\King-PC\Documents\Codex\paksho-pr64-publish-20261223`، شاخه `cursor/paksho-recovery-docs-path-roles-93ac`، مبدأ رسمی `antigravity1344-code/my-mobile-app`، درخت تمیز، HEAD برابر origin. هویت منبع این مسیر `com.paksho.customer` و `com.paksho.worker` است. مسیر توسعه پس از ادغام را ناظر تعیین می‌کند.
- ثبت پنج‌دقیقه‌ای زنده هنوز `candidate-0aa04be` را می‌خواند. آخرین snapshot خوانده‌شده پیش از این ثبت `2026-12-23T05-20Z` با HEAD `0aa04be` و شاخه `DETACHED` بود. وظیفه عوض نشد.

### انتقال ثبت پنج‌دقیقه‌ای — فقط روش، اجرا نشده
تا تأیید مسیر نهایی توسط ناظر، وظیفه `Paksho-Activity-Journal-5min` تغییر نمی‌کند. آزمون بوت موفق تکرار نمی‌شود. اسکریپت موجود `Retarget-PakshoJournal.ps1` برای این انتقال قابل استفاده نیست: هنوز انتظار دارد capture روی `C:\PKOTA` باشد و HEAD را `0aa04be` می‌خواهد.

پس از تأیید کتبی مسیر و SHA کامل:
1. مالک در Windows PowerShell 5.1 elevated، خروجی `Export-ScheduledTask` همان وظیفه را در فایل پشتیبان تازه ذخیره کند. پشتیبان `paksho-journal-task-backup-20261222.xml` بازنویسی نشود.
2. فقط آرگومان capture از `candidate-0aa04be` به مسیر تأییدشده عوض شود. عمل publish، نام وظیفه، و تعداد دو عمل ثابت بماند. وظیفه دوم ساخته نشود. `C:\PKOTA` و خود candidate ویرایش نشوند.
3. پیش از تغییر: مسیر مقصد origin رسمی داشته باشد، درخت تمیز باشد، و HEAD برابر SHA تأییدشده باشد.
4. پس از تغییر: دو snapshot متوالی با فاصله حدود ۳۰۰ ثانیه HEAD و شاخه مسیر تأییدشده را نشان دهند، و candidate همچنان روی `0aa04be` تمیز بماند.
5. بازگشت: اگر شاهد بالا جور نشد، همان XML پشتیبان تازه با `Register-ScheduledTask -Xml` برگردانده شود و capture دوباره `candidate-0aa04be` را بخواند. snapshotهای نوشته‌شده حذف نشوند.

محدودیت ابزار نصب‌شده: فهرست عمومی شاخه فقط `DETACHED`، `main`، `test/isolated-ota-20261213` و `integration/paksho-recovery-20261217` را با نام خودشان منتشر می‌کند. شاخه PR #64 در خروجی عمومی `other` می‌شود. تغییر این فهرست کار جداگانه laptop-control و نیازمند تأیید ناظر است. مقدار `approvedProduct` همچنان `0aa04be` است و به‌تنهایی ثابت نمی‌کند capture هنوز snapshot را می‌خواند.

### تعیین تکلیف شاخه و PR
جدول ۱۷ دسامبر در `docs/PAKSHO_BRANCH_DISPOSITION_2026-12-17.md` شاهد تاریخی است. وضعیت جاری:
- [PR #64](https://github.com/antigravity1344-code/my-mobile-app/pull/64) مسیر یکپارچه‌سازی است و ادغام نشده. ادغام فقط پس از گزارش بازبین مستقل روی SHA فعلی، سبز شدن کنترل‌های اجباری از جمله `governance`، و مجوز مالک.
- [PR #51](https://github.com/antigravity1344-code/my-mobile-app/pull/51) و [PR #61](https://github.com/antigravity1344-code/my-mobile-app/pull/61) ادغام نمی‌شوند. قواعد یکتای لازم منتقل شده است. بستن آن‌ها فقط پس از ادغام معتبر #64 و با تأیید ناظر است. اکنون بسته نمی‌شوند.
- `qa/paksho-reference-launcher-20261218` روی `f742320102091de8633f83b8c22c92fdda386511` سه فایل یکتا نسبت به integration دارد که در HEAD این شاخه نیستند: `scripts/reference-db-proof.cjs`، `scripts/reference-db-proof.test.mjs` و `docs/PAKSHO_REFERENCE_INFRASTRUCTURE_NEXT_2026-12-18.md`. تعیین تکلیف این سه فایل حفظ آرشیوی است. شاخه ادغام نشود و این فایل‌ها به مسیر یکپارچه‌سازی منتقل نشوند.
- `qa/protected-ref-negative-20261218` روی `6aaaf983579b9e90a71adf53668f683fb171fa3f` نسبت به merge-base با integration فایل یکتا ندارد. PR #60 بسته و ادغام‌نشده است. شاخه به‌عنوان شاهد حفظ شود.
- شاخه‌های `archive/20261217/*` و سه `backup/*` مرجع حفظ تاریخچه‌اند و بدون تأیید ناظر حذف نمی‌شوند.
- [laptop-control PR #1](https://github.com/antigravity1344-code/laptop-control/pull/1) و [PR #2](https://github.com/antigravity1344-code/laptop-control/pull/2) پیش‌نویس‌اند. ادغام یا حذف فقط با تأیید ناظر.
- PRهای بسته‌شده و ادغام‌نشده #37، #55 و #57 دوباره باز نمی‌شوند.

### ساختار تک‌مالک — ۲۳ دسامبر ۲۰۲۶
مالک ساختار تک‌مالک را انتخاب کرده است. سیاست دائمی در `docs/PROJECT_GOVERNANCE.fa.md` است. بازبینی ایجنتی تأیید انسانی GitHub نیست. ثبت قبلیِ الزام حساب شخصی دوم، شاهد همان تصمیم پیشین است و با این بخش جایگزین شده است.

مخزن عمومی و متعلق به کاربر `antigravity1344-code` است. تنها همکار همین حساب است. نویسندهٔ PR #64 و ارسال‌کنندهٔ آخرین تغییر نیز همین حساب است. نویسنده نمی‌تواند PR خودش را در GitHub Approve کند.

حفاظت خوانده‌شده و تغییرنکردهٔ `integration/paksho-recovery-20261217`: یک review تأییدکننده، تأیید آخرین push توسط غیر از pusher، رد review کهنه، شش check اجباری، strict، و `enforce_admins`. حفاظت `main` صفر review اجباری دارد و در این ثبت عوض نشد.

پیشنهاد تغییر حفاظت، فقط برای تأیید ناظر و اجرا نشده:
- روی `integration/paksho-recovery-20261217`: `required_approving_review_count` از ۱ به ۰، و `require_last_push_approval` از true به false.
- بدون تغییر بمانند: شش check اجباری شامل `governance`، `scan`، رگرسیون و هر دو Release preflight، `release-identity`، strict، `enforce_admins`، منع force push و منع حذف شاخه، و حل گفت‌وگو.
- `main` تغییر نکند.
این پیشنهاد Approve انسانی GitHub را با بازبینی ایجنتی عوض نمی‌کند. پس از آن هم ادغام فقط با گزارش بازبین روی SHA فعلی، قبولی `governance` و مجوز مالک مجاز است.
