# تعیین تکلیف پوشه‌های پاک‌شو — ۲۳ دسامبر ۲۰۲۶

تصمیم مالک (۲۳ دسامبر): فقط یک مسیر توسعه فعال بماند و checkoutهای قدیمی **پس از حفاظت اطلاعات** حذف شوند. آرشیو و پشتیبان‌های محافظت‌شده حذف نمی‌شوند.

**نتیجه:** ۱۱ checkout بازنشسته حذف شد. ۴ checkout باقی ماند، چون کنترل «نبود ارجاع فعال» را نگذراند.

## snapshot تاریخی محفوظ

نتیجهٔ یکپارچه‌سازی روی `main` در `94f3dc83cf978f7308adaca5ebf5d3997f0a0b6d` است. مسیر توسعهٔ مصوب `C:\Paksho` است. پوشهٔ زیر snapshot تاریخی است و مسیر توسعهٔ جاری نیست.

- `C:\Users\King-PC\AppData\Local\PakshoRecovery\candidate-0aa04be`
- HEAD `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`، tree `e943950bd4f6e61df600f6fca4dcabc9b8f0068f`، detached و تمیز
- مرجع محصول همان `0aa04be` است و تغییر نکرد.

## حذف‌شده‌ها (۱۱ مورد)

`ARCHIVE` یعنی `C:\Users\King-PC\Paksho-Development-Archive\retired-checkouts-20261223` (محل میانی انتقال).

| مسیر حذف‌شده | مسیر اولیه | شناسه آرشیو |
|---|---|---|
| `ARCHIVE\cleaning-mobile` | `C:\Users\King-PC\cleaning-mobile` | `cleaning-mobile` |
| `ARCHIVE\my-mobile-app-identity-docs-20261210` | `C:\Users\King-PC\my-mobile-app-identity-docs-20261210` | همان نام |
| `ARCHIVE\paksho-otp-staging-8e257cf` | `C:\Users\King-PC\paksho-otp-staging-8e257cf` | همان نام |
| `ARCHIVE\paksho-security-b67cf23` | `C:\Users\King-PC\paksho-security-b67cf23` | همان نام |
| `ARCHIVE\paksho-security-phase3-2cc28dd` | `C:\Users\King-PC\paksho-security-phase3-2cc28dd` | همان نام |
| `ARCHIVE\pkdev` | `C:\pkdev` | `pkdev` |
| `ARCHIVE\pkdocs-dev` | `C:\pkdocs-dev` | `pkdocs-dev` |
| `ARCHIVE\PKOTA-SERVER-995107` | `C:\PKOTA-SERVER-995107` | همان نام |
| `ARCHIVE\review-49847259776-1` | `...\PakshoRecovery\review-49847259776-1` | همان نام |
| `C:\PKGOV` | همان | `PKGOV` |
| `C:\Users\King-PC\Desktop\PAKSHO_EXPO_CONFIG_REVIEW_20261212` | همان | همان نام |

## باقی‌مانده‌ها (حذف نشدند)

| مسیر | کنترلی که رد شد |
|---|---|
| `C:\Users\King-PC\my-mobile-app` | worker فعال Cursor |
| `C:\Users\King-PC\Desktop\my-mobile-app` (با `my-cleaning-site`) | workerهای فعال Cursor؛ ویندوز هم جابه‌جایی آن را به‌علت «در حال استفاده» رد کرد |
| `C:\PKOTA` | worker فعال Cursor؛ `node_modules` پوشه `Documents\Codex\2026-12-16\new-chat-5\paksho-code-audit` به آن junction است |
| `...\Documents\Codex\paksho-integration-docs-20261222` | worker فعال Cursor |

این چهار مورد هم آرشیو شده‌اند و آزمایش بازیابی را گذرانده‌اند. Cursor workerهای متوقف‌شده را دوباره راه می‌اندازد. ثبت آن‌ها در تنظیم Cursor تغییر داده نشد.

**کار مالک:** این چهار workspace را از workerهای Cursor بردارید. سپس اجرا شود:

```powershell
$a='C:\Users\King-PC\Paksho-Development-Archive\retired-checkouts-cas-20261223'
node "$a\delete-verified.cjs" PKOTA my-mobile-app Desktop-my-mobile-app paksho-integration-docs-20261222
```

اسکریپت اگر پوشه از زمان آرشیو تغییر کرده باشد، فرایندی به آن ارجاع دهد یا قفل باشد، حذف نمی‌کند. در صورت تغییر، ابتدا `node "$a\paksho-archive.cjs" backup <شناسه>` و `node "$a\restore-test.cjs" <شناسه>` اجرا شود.

## آرشیو محافظت‌شده

`C:\Users\King-PC\Paksho-Development-Archive\retired-checkouts-cas-20261223` (دسترسی فقط مالک، SYSTEM و Administrators؛ خارج از GitHub)

- ۱۵ پوشه؛ ۲۶۶۶ فایل یکتا با SHA-256 (حدود ۱٫۰ گیگابایت)؛ مانیفست هر پوشه در `manifests`.
- شامل `.git` کامل (کامیت، شاخه، stash، reflog)، فایل‌های تغییرکرده، ثبت‌نشده، مخفی و ignored از جمله `.env` و خروجی‌های APK.
- **کنار گذاشته‌شده (قابل تولید دوباره):** `node_modules`، `.gradle`، `.cxx` و در `android\...\build` پوشه‌های `intermediates`، `tmp`، `generated` و `kotlin`.
- آزمایش بازیابی هر ۱۵ مورد موفق: هش تک‌تک فایل‌ها برابر؛ برای مخزن‌ها HEAD، refها، stash، `git status` و خروجی `fsck` برابر مبدأ (`restore-test-results.json`). مخزن دسکتاپ از پیش یک `origin/HEAD` خراب داشت و همان وضع حفظ شده است.
- پیش از حذف هر پوشه، مبدأ دوباره فایل‌به‌فایل با آرشیو تطبیق داده شد (`deletion-log.json`).
- پس از حذف، هش همهٔ blobها دوباره بررسی شد: بدون خرابی.
- `keystore.properties` دو پوشه جداگانه در `keystore-properties` هم نگه داشته شد؛ هش قبل و بعد برابر. فایل‌های کلید `.jks` و `.p12` بیرون از checkoutها و بدون تغییرند. هیچ محتوای محرمانه‌ای چاپ یا به GitHub فرستاده نشد.
- بستهٔ قبلی `folder-disposition-20261223` (bundle چهار کامیت دسکتاپ و patchها) هم حفظ شده است.
- worktreeهایی که مخزن اصلی‌شان (`PAKSHO_TEST_ONLY_20261211`) از پیش مفقود بود (`PKOTA`، `PKGOV` و سه مورد دیگر) فقط به‌صورت فایل حفظ شده‌اند.

**بازیابی:** `node "$a\paksho-archive.cjs" restore <شناسه> <مسیر خالی>`. مسیر مبدأ هنگام آرشیو در `manifests\<شناسه>.json` است. برای worktree، مخزن اصلی را هم برگردانید و `git worktree repair` اجرا کنید. junctionها در مانیفست ثبت‌اند و بازسازی نمی‌شوند.

**پشتیبان دیسک دوم — ۲۳ دسامبر ۲۰۲۶:** نسخهٔ مستقل روی `D:\Paksho-Independent-Backup-20261223` ساخته شد. شمار فایل آرشیو CAS برابر مبدأ است (۲۶۸۹). snapshot تاریخی `candidate-0aa04be` با HEAD `0aa04be1d1e0ce0e800e929475d8995fa72f4d31` و tree `e943950bd4f6e61df600f6fca4dcabc9b8f0068f` روی همان دیسک کپی شد (۶۹۷ فایل). بستهٔ `folder-disposition-20261223` هم کپی شد. مبدأ روی دیسک `C:` حذف نشد.

## پوشه‌هایی که checkout بازنشسته نیستند و دست نخوردند

- محیط‌های فعال: `paksho-0aa04be-verify-20261222` (مرجع احراز)، `paksho-pkota-independent-20261222` (`node_modules` مرجع احراز به آن junction است)، `paksho-pr64-publish-20261223` (انتشار همین مستندات).
- پشتیبان و انتشار: `paksho-backups`، `Paksho-Safety-Backups`، `paksho-snapshot-20261121`، `paksho-sync-backup-20261117-155905`، `PakshoPrivateBackups`، `Paksho-Release-Archive`، `Paksho-APK-Archive`، `Paksho-Activity-Archive`، `Paksho-Journal-Exchange`، `paksho-secrets`، `Paksho-release-key`، `Paksho-Diagnostics`، `PakshoProxy`.
- پوشه‌های غیر Git که بررسی محتوایی کامل نشده‌اند: سایر زیرپوشه‌های `PakshoRecovery`، پوشه‌های تاریخ‌دار `Documents\Codex\2026-*`، `paksho-local-*`، `paksho-pkota-protect-20261222`، `C:\Paksho-Isolated-Verified-995107`، پوشه‌های APK/آزمون روی Desktop و پوشه‌های موقت `%TEMP%\paksho-*`.
- خود `C:\Users\King-PC` یک مخزن Git محلی است؛ دست نخورد.

## سلامت پس از حذف

- candidate و مرجع احراز: `0aa04be`، تمیز، `git fsck` بدون خطا.
- runner `actions.runner.antigravity1344-code-laptop-control.LENOVO-YOGA370`: Running.
- ثبت پنج‌دقیقه‌ای: snapshotهای `02-10Z` و `02-15Z` با HEAD `0aa04be` و درخت تمیز.
- **ایراد مستقل و ازپیش‌موجود:** `Paksho Backup Pull` با کد ۱ تمام می‌شود. `pull.log` دست‌کم از ۱۹ دسامبر می‌نویسد `no daily backup found on server`. آخرین پشتیبان دریافتی `daily-20261217` است. باید جداگانه پیگیری شود.
