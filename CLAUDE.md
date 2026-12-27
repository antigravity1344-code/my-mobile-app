# الزام مقدم — ۲۰ دسامبر ۲۰۲۶

پیش از هر مأموریت `AGENTS.md` و `docs/PROJECT_GOVERNANCE.fa.md` را از main راه‌دور بخوان و اجرا کن. وضعیت‌ها و مسیرهای تاریخی این فایل را زنده احراز کن؛ push مستقیم main ممنوع و پذیرش مالک فقط طبق سیاست Release است.

# راهنمای ایجنت‌های پروژه پاکشو

**الزام مقدم:** پیش از هر مأموریت ترتیب مطالعه در `AGENTS.md` را اجرا کن: ابتدا `AGENTS.md`، سپس `docs/PROJECT_GOVERNANCE.fa.md` و `docs/SOURCE_IDENTITY.md`، آنگاه وضعیت زندهٔ GitHub.

**لینک مستقیم سند اصلی تحویل (برای همه ایجنت‌ها):** https://github.com/antigravity1344-code/my-mobile-app/blob/main/docs/PROJECT_HANDOFF.fa.md

**الزام شروع:** صرف مشاهده این لینک کافی نیست؛ سند اصلی را باز کن، بخوان و در گزارش اولیه تأیید کن که بررسی شده است.

**شاخه پیش‌فرض GitHub را در شروع هر مأموریت زنده بررسی کن.** `main` مرجع قوانین و نتیجهٔ یکپارچه‌سازی است. هویت نسخه و مسیر جاری را از `docs/SOURCE_IDENTITY.md` و GitHub زنده بخوان. مسیر توسعهٔ مصوب `C:\Paksho` است.

**وضعیت فعلی (آخرین احراز: ۲۷ دسامبر ۲۰۲۶؛ این بخش با GitHub زنده به‌روز می‌شود):**

- **مخزن و مرجع توسعه:** مخزن رسمی `antigravity1344-code/my-mobile-app`؛ شاخهٔ پیش‌فرض زنده `main` است. HEAD مبنای فعلی main: `6c623c542794125dd79000200923533ad21b1225` (ادغام PR #77، ۲۶ دسامبر ۲۰۲۶).
- **ادغام‌های تکمیل‌شده:** PR [#74](https://github.com/antigravity1344-code/my-mobile-app/pull/74) در `43adecda9f25d7c5d539dbede1221d9c8fe3c395`، PR [#75](https://github.com/antigravity1344-code/my-mobile-app/pull/75) در `c2d42dde98f08a7565693bea9bdf3fe6a5cb448b` و PR [#77](https://github.com/antigravity1344-code/my-mobile-app/pull/77) در `6c623c542794125dd79000200923533ad21b1225` ادغام شده‌اند و CI پس از ادغام آن‌ها موفق است. PR [#76](https://github.com/antigravity1344-code/my-mobile-app/pull/76) (شاخهٔ `docs/single-active-phone-release-20261226`، HEAD `74c6d8c615778bae74eb7884ae2d47c7c9099353`) همچنان باز و با منع ادغام مالک HOLD است.
- **مأموریت جاری:** اصلاح مستنداتی وضعیت جاری طبق مجوز مالک در [Issue #13](https://github.com/antigravity1344-code/my-mobile-app/issues/13#issuecomment-8107180987) روی شاخهٔ مستقل مستنداتی و PR به main؛ بدون تغییر محصول، قوانین، CI یا سرور و بدون ادغام. ادغام فقط پس از بازبینی مستقل روی همان HEAD و مجوز جداگانهٔ مالک مجاز است.
- **دامنهٔ مالی مرحله اول:** موتور تعرفه حفظ شده است. اجزای سفارش شامل دستمزد پایه، اضافه‌کاری، ابزار، هزینه‌های جانبی و فوق‌العاده طلایی‌اند. سیاست کمیسیون نسخه‌دار و قابل تنظیم مدیر است؛ پیش‌فرض فقط دستمزد پایه مشمول می‌شود. نرخ/نسخه/قواعد در پذیرش موفق سفارش قفل می‌شوند؛ تغییر بعدی مدیر روی سفارش پذیرفته‌شده اثر ندارد؛ کسر فقط پس از قطعی‌شدن مبلغ نهایی و یک‌بار انجام می‌شود. اضافه‌کاری سفارش قفل‌شده فقط از مبلغ تمدید تأییدشده خوانده می‌شود و در نبود آن صفر است. snapshotهای تاریخی تغییر نمی‌کنند و سفارش جاری فاقد قفل بدون تصویب ناظر مهاجرت نمی‌شود.
- **CI:** روی `6c623c542794125dd79000200923533ad21b1225` هر پنج workflow از نوع push موفق‌اند: [Secret scan](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51973702863)، [Governance checks](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51973702906)، [Release identity checks](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51973702894)، [Paksho UI safe integration](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51973702857/job/160694169069) و [Release preflight](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51973702997). در اجرای ۵۱۹۷۳۷۰۲۸۵۷ آزمون‌های Vitest ۶۰۷/۶۰۷ در ۱۱۷ فایل و `node --test` سرور ۵۳۳/۵۳۳ با skipped صفر موفق و job اندروید Debug skipped است. کنترل `Governance checks` روی PR تا ثبت بازبینی مستقل تأییدشده، نتیجهٔ بازبینی، SHA بازبینی و پذیرش مالک ناموفق می‌ماند. این شکست مانع حاکمیتی است، نه لزوماً شکست تست محصول.
- **تصمیم مالی قطعی مالک برای PR #74 (۲۵ دسامبر ۲۰۲۶):** محاسبه و ثبت کسری دستمزد تضمین‌شده متخصص، جبران تخفیف تبلیغاتی، مشوق‌ها و تسویه‌های مرتبط وارد چرخه خودکار مالی نمی‌شوند و خارج از سیستم با توافق مستقیم مدیر با متخصص یا مشتری حل می‌شوند. این تصمیم جایگزین تصمیم قبلی متعارض همین روز است و آن تصمیم منسوخ شده است. موتور تعرفه، تفکیک پنج‌گانه اجزای مبلغ، سیاست قابل تنظیم کمیسیون، قفل هنگام پذیرش و کسر یک‌باره پس از قطعی‌شدن مبلغ حفظ می‌شوند؛ تغییر کد محصول برای کسری یا جبران تخفیف در PR #74 لازم نیست. این تصمیم در `docs/ARCHITECTURE_DECISIONS.md`، `docs/PRODUCT_REGRESSION_REGISTER.fa.md` و `docs/PROJECT_HANDOFF.fa.md` ثبت شده است.
- **محیط محلی و منابع خصوصی:** مسیر توسعهٔ مصوب `C:\Paksho`، شاخهٔ `main` و هم‌ترازی آن با `origin/main` (`6c623c542794125dd79000200923533ad21b1225`) با درخت تمیز احراز شد. `docs/SOURCE_IDENTITY.md` در همین اصلاح مستنداتی به همین نقطهٔ زنده به‌روز شد؛ مقدار زندهٔ main در بالا مقدم است. آخرین دفتر پنج‌دقیقه‌ای، سیاست خصوصی Cursor/Grok و سهمیهٔ جاری در این نشست بررسی نشدند و هیچ مقداری حدس زده نشده است.
- **سرور، سایت، گوشی و انتشار:** در این مأموریت وضعیت سرور عملیاتی، سایت و باینری‌های نصب‌شده دوباره بررسی نشده است؛ گزارش‌های تاریخی آن‌ها وضعیت زنده را اثبات نمی‌کنند. بازیابی عملیاتی دادهٔ واقعی (restore) و پذیرش واقعی گوشی همچنان NOT VERIFIED و باز است؛ ادغام PR #77 و آزمون با دادهٔ ساختگی، پذیرش عملی دادهٔ واقعی نیست. هیچ تغییر سرور، Deploy، APK، نصب گوشی یا OTA انجام نشده و توقف ساخت/آزمایش نسخه‌های قدیمی پابرجاست.
- **سه گام بعدی:** (۱) بازبینی مستقل دقیقاً روی HEAD همین PR مستنداتی و ثبت نتیجه؛ (۲) پس از مجوز جداگانهٔ مالک، تکمیل طرح موجود آماده‌سازی staging طبق ممیزی مستقل [8107079287](https://github.com/antigravity1344-code/my-mobile-app/issues/13#issuecomment-8107079287) (فقط DNS/TLS/ورودی محدود، دادهٔ مستقل، پیامک ساختگی، پرداخت غیرفعال و rollback)؛ (۳) تعیین تکلیف PR #76 (HOLD) و هر تصمیم محصول یا آزمون فقط با مجوز جداگانهٔ مالک. Deploy، APK و OTA فقط با مجوزهای جداگانهٔ مصوب.

**قانون نگهداری این بخش:** وضعیت را همیشه با ویرایش همین چند خط (جای مقدار کهنه را با تازه عوض کن) به‌روز کن، نه با افزودن بولت «وضعیت … تاریخ» تازه به زیر آن. ثبت تاریخ‌دار و کامل هر تغییر فقط در سند تحویل (`docs/PROJECT_HANDOFF.fa.md`) انجام می‌شود.

**روش آزمون:** Metro فقط برای توسعهٔ خصوصی طبق `docs/RELEASE_POLICY.fa.md` و `docs/PROJECT_GOVERNANCE.fa.md` مجاز است و پذیرش مالک محسوب نمی‌شود. تا دستور بعدی مالک، آزمایش نسخه‌های قدیمی و ساخت APK جدید متوقف است. هویت نسخه و مسیر جاری: `docs/SOURCE_IDENTITY.md`. این بند مجوز Merge یا تغییر شاخه نیست.

## دستور واحد ورود ایجنت تازه — قابل کپی و استفاده مجدد

> تو ایجنت تازه پروژه پاکشو هستی. **مخزن رسمی:** https://github.com/antigravity1344-code/my-mobile-app . تنها ورودی تو همین آدرس است؛ از روی اسناد داخل مخزن مأموریت را بشناس.
>
> ابتدا از شاخه `main` فایل `AGENTS.md` را بخوان؛ سپس `docs/PROJECT_GOVERNANCE.fa.md`، `docs/SOURCE_IDENTITY.md`، `CLAUDE.md`، `docs/PROJECT_HANDOFF.fa.md`، `docs/ARCHITECTURE_DECISIONS.md` و [Issue #13](https://github.com/antigravity1344-code/my-mobile-app/issues/13) را بررسی کن. اسناد تاریخی را به‌عنوان snapshot بخوان، نه وضعیت زنده. برای داده‌های متغیر، GitHub را مستقیماً بررسی کن: default branch، HEAD شاخه مرجع، PRهای باز، base/head SHA، CI همان SHA و موانع ادغام. اگر دسترسی نداری، صریحاً اعلام کن؛ حدس نزن و اطلاعات را از مالک درخواست کن.
>
> این نوبت **فقط‌خواندنی** است. گزارش کوتاه شش‌بندی بده: (۱) هدف کنونی و معیار پایان، (۲) شاخهٔ پیش‌فرض زنده، نتیجهٔ یکپارچه‌سازی روی `main`، snapshot تاریخی و مسیر توسعهٔ مصوب `C:\Paksho` را جدا گزارش کن، (۳) کارهای بسته و PRهای باز، (۴) شرط و شواهد پذیرش باگ طبق Issue #13، (۵) عملیات نیازمند مجوز و checkpoint مجاز، (۶) سه گام بعدی برای تکمیل یکپارچه‌سازی، با رعایت توقف آزمون نسخه‌های قدیمی و ساخت APK جدید. در پایان منابع واقعاً خوانده‌شده، SHAهای زنده و محدودیت‌ها را ذکر کن.
>
> هیچ کدنویسی، Commit/Push، ساخت شاخه، Merge/Rebase، Force Push، حذف، تغییر CI/تنظیمات، Deploy یا ممیزی/بازنویسی فراگیر انجام نده؛ منتظر دستور ناظر و مالک بمان. نتایج تست قدیمی را به SHA جدید نسبت نده.

این متن **آزمون ورودی و تحویل اولیه** است؛ بعد از پذیرش آن، هر مأموریت توسعه باید جداگانه با محدوده و اجازه مالک تعریف شود.

**شرط خاتمهٔ یکپارچه‌سازی — ۲۳ دسامبر ۲۰۲۶:** به دستور مالک، یکپارچه‌سازی فقط وقتی خاتمه‌یافته اعلام شود که یک ایجنت تازه، بدون اطلاع از گفت‌وگوهای قبلی، همین آزمون را فقط از اسناد مخزن و GitHub زنده انجام دهد. ایجنت تازه باید این دو را جدا گزارش کند و یکی را به‌جای دیگری معرفی نکند:

1. snapshot تاریخی محفوظ: `0aa04be1d1e0ce0e800e929475d8995fa72f4d31` با شناسه‌های `com.paksho.customer.isolatedrelease` و `com.paksho.worker.isolatedrelease`.
2. منبع جاری: نتیجهٔ ادغام PR #67 روی `main` در `94f3dc83cf978f7308adaca5ebf5d3997f0a0b6d`، بازگرداندن شناسه‌ها در `03d10d8644a2ac5a669be206c536add89e2b43fd`، با `com.paksho.customer` و `com.paksho.worker`. HEAD زنده را از GitHub بخواند. مسیر توسعهٔ مصوب `C:\Paksho` است.

هیچ‌یک از APKهای نصب‌شده اجرای `0aa04be` را اثبات نمی‌کند. آزمایش نسخه‌های قدیمی و ساخت APK جدید فعلاً متوقف است. دستور ورود بالا اسناد را از `main` می‌خواند. آزمون خاتمه فقط پس از رسیدن این متن به `main` با تأیید ناظر معتبر است؛ پیش از آن، خواندن `main` این شرط را نشان نمی‌دهد. جزئیات هویت‌ها و مسیر جاری: `docs/SOURCE_IDENTITY.md`. ساختار تک‌مالک و بازبینی مستقل ایجنتی در `docs/PROJECT_GOVERNANCE.fa.md` است. بازبینی ایجنتی تأیید انسانی GitHub نیست و با تغییر کامیت باید دوباره روی SHA جدید بررسی شود.

قبل از هر کار، ترتیب مطالعهٔ `AGENTS.md` را اجرا کن و این منابع را در صورت نیاز مأموریت بخوان:
- [سند اصلی تحویل فارسی](docs/PROJECT_HANDOFF.fa.md)
- [ممیزی شاخه‌ها](docs/PROJECT_BRANCH_AUDIT.fa.md) و [مکمل](docs/PROJECT_BRANCH_AUDIT_SUPPLEMENT.fa.md)
- [تصمیم‌های معماری](docs/ARCHITECTURE_DECISIONS.md) و [Issue #11](https://github.com/antigravity1344-code/my-mobile-app/issues/11)

ابتدا `git status --short --branch`، `git rev-parse HEAD`، `git remote -v` و وضعیت واقعی PRهای باز و CI را از GitHub زنده بررسی کن. قبل از هر ویرایش، گزارش فقط‌خواندنی از وضعیت پروژه و اقدام پیشنهادی بده. شواهد قدیمی را به head جدید تعمیم نده.

**بدون اجازه صریح مالک:** ساخت شاخه، merge/rebase، حذف، force-push، deploy، تغییر CI یا تنظیمات و تصمیم مالی D-60 ممنوع است. Commit/Push فقط طبق استثنای محدود checkpoint در شاخه اختصاصی ایجنت (بخش سیاست زیر) مجاز است. شاخه‌های بازگشت و کارهای ادغام‌نشده محفوظ‌اند. پس از کار مجاز، سند تحویل را به‌روزرسانی کن.

---

# Claude Code — project context















<!-- cloude-code-toolbox:mcp-skills-awareness-begin -->

### MCP & Skills awareness (Cloude Code ToolBox)

_Last synced: 2026-09-04T11:21:58.150Z._

- **Full report:** `.claude/cloude-code-toolbox-mcp-skills-awareness.md` in this workspace (auto-overwritten on each scan). Use it as ground truth for configured servers and skill folders.
- **MCP:** For **live tools** in Claude Code, enable the matching server via `/mcp`. Servers are configured in `~/.claude.json` (user) and `.mcp.json` (project).
- **When the user’s task matches a server** (e.g. Confluence work and a **Confluence** / **Atlassian** MCP is listed), **prefer that server id** and plan on tool use—not only file search.
- **Skills:** Folders below contain `SKILL.md`; attach or cite paths in chat when relevant.

#### Workspace MCP

- `c:\Users\mohammad\Desktop\cleaning-mobile\.mcp.json` _(workspace: cleaning-mobile)_ — _file missing_

_No active workspace servers in mcp.json._

#### User MCP

- `C:\Users\mohammad\.claude.json` — _no servers defined_

_No active user-scoped servers in mcp.json._

#### Project skills

_None found (or no workspace open)._

#### User skills

_None found._

<!-- cloude-code-toolbox:mcp-skills-awareness-end -->


---

## سیاست مصوب حفظ کار و تحویل بین ایجنت‌ها — ۱۳ اکتبر ۲۰۲۶

هدف: جلوگیری از نابودی تغییرات منتشرنشده در محیط‌های موقت Claude Code، Codex و دیگر ایجنت‌ها. **ثبت کار (Commit/Push) با تأیید یا ادغام (Merge) تفاوت دارد.**

- هر ایجنت برای **شاخه کاری اختصاصیِ موجود و متعلق به مأموریت خودش** مجاز است تغییرات همان مأموریت را، حتی اگر ناتمام باشد، با پیام شفاف `WIP` یا `checkpoint` Commit و Push کند. قبل از Push، `git status`، شاخه/remote، `fetch` و عدم واگرایی غیرمنتظره را بررسی کند؛ هرگز Force Push نکند.
- این مجوز **شامل ایجاد شاخه جدید، Push مستقیم به `main`، تغییر شاخه دیگران، Merge/Rebase، حذف/Reset، تغییر تنظیمات/CI/Deploy یا تغییر سیاست مالی D-60 نیست**؛ همه این موارد همچنان به اجازه صریح مالک نیاز دارند. اگر ایجنت شاخه اختصاصی ندارد، پیش از ساخت یا انتخاب شاخه از مالک اجازه بگیرد.
- پیش از توقف، تعویض ایجنت یا پایان سهمیه، ایجنت باید وضعیت را تحویل دهد: نام شاخه، HEAD و SHA آخرین Commit منتشرشده، لینک PR/Commit، فهرست فایل‌های تغییرکرده، تست‌های واقعاً اجراشده، کارهای باز، و وضعیت `git status --short`. فایل‌های untracked/ignored و کارهای خارج از Git را صریحاً گزارش کند. **ادعای تحویل کامل فقط زمانی مجاز است که تغییرات مجاز در remote موجود و قابل بازیابی باشند.**
- اسرار، توکن‌ها، داده واقعی کاربران، دیتابیس و فایل‌های حساس نباید Commit/Push شوند؛ برای آنها روش انتقال امن جداگانه و تأیید مالک لازم است. اگر Push امن نیست، توقف و گزارش دقیق اجباری است.
- ایجنت بعدی از آخرین Commit منتشرشده و سند تحویل ادامه می‌دهد؛ کار انجام‌شده را تکرار نمی‌کند و شواهد قدیمی را به HEAD جدید تعمیم نمی‌دهد. در هر نقطه اختلاف یا خطر از دست رفتن داده، عملیات متوقف و موضوع به ناظر اعلام شود.

این سیاست فقط **مجوز محدود checkpoint در شاخه اختصاصی** است، نه مجوز ادغام یا انتشار محصول.

---

## خط مبنای فنی و سیاست جلوگیری از بازکاری — مصوب ۱۳ اکتبر ۲۰۲۶

**مرجع کامل: [Issue #13 — خط مبنای فنی پاکشو](https://github.com/antigravity1344-code/my-mobile-app/issues/13).** تمام ایجنت‌های تازه و فعلی باید این Issue را پیش از پیشنهاد ممیزی مجدد، اصلاح ساختاری یا تغییر تصمیم‌های تأییدشده بخوانند. این بخش مکمل تصمیم‌های معماری و سیاست checkpoint است، نه جایگزین آنها.

- اولویت انحصاری فعلی تکمیل یکپارچه‌سازی و تثبیت مرجع واحد است. تا دستور بعدی مالک، آزمایش نسخه‌های قدیمی و ساخت APK جدید متوقف است. مسیر و هویت: `docs/SOURCE_IDENTITY.md`.
- دروازه پذیرش ایراد: هر ایراد جدید باید SHA/فایل مرتبط، رفتار و شاهد بازتولیدپذیر یا سناریوی امنیتی مشخص، شدت P0 تا P3، پیامد و **حداقل اصلاح ضروری** داشته باشد؛ وضعیت آن را روی HEAD هدف تأیید کن.
- P0/P1 تأییدشده: رفع ضروری و تست رگرسیون؛ P2: ثبت و اولویت‌بندی مگر مانع آزمون؛ P3/نظر سلیقه‌ای/ایراد نظری بی‌شاهد: backlog، نه توقف پروژه یا بازنویسی.
- تعویض ایجنت دلیل شروع ممیزی سراسری یا بازکردن تصمیم معماری مصوب نیست. تغییر دامنه یا تصمیم مصوب نیازمند شاهد جدید و تأیید مالک است. مأموریت 007 بسته است و تکرار نشود.
- وضعیت PRهای #9، #10، #12 و CI را روی SHAهای زنده بررسی کن؛ «قابل ادغام» به معنای «ادغام شده و آزموده روی نسخه نهایی» نیست. CI اجرا‌نشده مساوی شکست تست نیست.
- هیچ Merge، Rebase، Force Push، حذف شاخه، تغییر CI/تنظیمات، تصمیم D-60 یا Push مستقیم روی شاخه مرجع بدون تأیید صریح مالک انجام نشود. تنها checkpoint روی شاخه اختصاصی موجود طبق سیاست قبلی مجاز است.
- هر مأموریت با معیار پذیرش مشخص، کمترین تغییر، شواهد واقعی و گزارش کوتاه در GitHub تمام می‌شود؛ هدف نزدیک شدن به تست گوشی است.


## الزام تأیید با کد واقعی قبل از اقدام — ۲۰۲۶-۱۱-۲۰

هیچ سندی (`CLAUDE.md`، `docs/PROJECT_HANDOFF.fa.md`، `docs/ARCHITECTURE_DECISIONS.md` و مشابه) به‌تنهایی کافی نیست تا نتیجه گرفته شود یک قابلیت **در کد وجود دارد یا وجود ندارد**. سندها می‌توانند قدیمی/اشتباه باشند (نمونهٔ واقعی: D-60 که سند «ساخته نشده» نوشته بود، در حالی که معادل عملکردی‌اش از کامیت `916c33b` با نام دیگری — `worker_offers` به‌جای `ServiceOffer`/`service_offers` — در `server/workerOffers.js` ساخته شده بود).

- پیش از **هر** اقدامی که به ادعای «این قابلیت ساخته نشده / وجود ندارد / باید از صفر ساخته شود» تکیه می‌کند (شروع ساخت یک قابلیت، ممیزی، یا جواب به مالک دربارهٔ وضعیت یک قابلیت)، آن ادعا باید با جست‌وجوی واقعی در کد/تاریخچهٔ گیت‌هاب (`grep`، `git log`) تأیید شود، نه فقط پذیرفته شود.
- جست‌وجو فقط با نام دقیقی که سند استفاده کرده کافی نیست؛ چون نام واقعی در کد می‌تواند فرق داشته باشد. چند کلیدواژهٔ مرتبط (فارسی و انگلیسی، مترادف‌ها، مفهوم کلی‌تر) را هم بررسی کن.
- این الزام برای تصمیم‌های کوچک و بی‌اهمیت لازم نیست؛ فقط برای جایی که نتیجه‌اش «پس این را می‌سازم» یا «پس این وجود ندارد» به مالک گفته می‌شود.


## الزام تشخیص نسخه — ۲۰۲۶-۱۰-۲۱

پیش از ساخت، نصب، تأیید تست گوشی یا تحویل، بخش «روش ثابت اثبات نسخه و تحویل» در `docs/SOURCE_IDENTITY.md` را بخوان و زنجیره شواهد آن را ثبت کن. نام شاخه، آیکون، نشان dirty یا نصب موفق به‌تنهایی اثبات نسخه نیست. مسیر، SHA، تغییرات ثبت‌نشده، APK نصب‌شده و بسته واقعاً بازشده را تفکیک کن. این الزام مجوز commit/push، حذف، جابه‌جایی یا ادغام شاخه‌ها نیست.


### Verified device workflow (2026-10-21)
Read docs/SOURCE_IDENTITY.md before any standalone APK build/install acceptance. Use scripts/verified-phone.cjs with the approved full SHA, branch, role and exact phone serial; never infer identity from launcher icons. Until the owner lifts the current stop, do not build a new APK or test old installed versions. This does not authorize commit/push or branch operations.


**الزام دائمی:** پیش از شروع، `docs/PROJECT_GOVERNANCE.fa.md` را مطالعه و اجرا کن. نتیجهٔ کنترل‌های GitHub و شواهد تکمیل کار را گزارش کن.

## نقطه تحویل پس از ادغام PR #74 — ۲۶ دسامبر ۲۰۲۶

این ثبت بر وضعیت‌های pending تاریخی PR #74 مقدم است. HEAD بازبینی‌شده `8871d71f60fd864091532ae07ac1eef2e975b49f`، رأی مستقل APPROVED، پذیرش مشروط مالک و Governance موفق [51848065240](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51848065240). ادغام در `43adecda9f25d7c5d539dbede1221d9c8fe3c395` و پنج CI پس از ادغام موفق: [integration](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51848424398)، [governance](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51848424487)، [identity](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51848424450)، [preflight](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51848424420)، [security](https://github.com/antigravity1344-code/my-mobile-app/actions/runs/51848424417). مبنای قبل از ادغام `4a19b1ee6146a4f308f7e1ceb1c0135fcfbd80aa`؛ در صورت نیاز بازگشت فقط با PR مجاز و بررسی اثر داده‌های مالی و سازگاری سفارش‌ها، نه reset یا بازنویسی سوابق. پذیرش عملی گوشی باز است. تعیین تکلیف تاریخی ۲۶ شاخه و ۱۰ PR قبلاً انجام و ۲۱ ref آرشیوی با حفظ اصل‌ها ثبت شده است؛ [جدول مصوب](https://github.com/antigravity1344-code/my-mobile-app/blob/4c64e9847fd0796990eb6b7b31b8b072d7c3d162/docs/PAKSHO_BRANCH_DISPOSITION_2026-12-17.md)، [تحویل ۱۸ دسامبر](https://github.com/antigravity1344-code/my-mobile-app/issues/13#issuecomment-7850362011)، [تحویل ۲۳ دسامبر](https://github.com/antigravity1344-code/my-mobile-app/issues/13#issuecomment-7995101803). وجود ۶۳ شاخه و ۲۰ PR بسته بدون ادغام در فهرست بعدی، دلیل بلاتکلیفی نیست. فقط اختلاف فهرست جدید با سوابق مصوب و موارد واقعاً فاقد تعیین تکلیف بررسی شوند؛ بازگشایی یا تکرار ممیزی قبلی بدون شاهد تازه ممنوع است. هیچ حذف مجاز نیست. شواهد تحویل در [Issue #13](https://github.com/antigravity1344-code/my-mobile-app/issues/13#issuecomment-8076500137). هیچ APK، OTA یا تغییر سرور مجاز نشده است.
