# تعیین تکلیف پوشه‌های پاک‌شو — ۲۳ دسامبر ۲۰۲۶

این سند مسیر واحد توسعه و وضعیت آرشیو را ثبت می‌کند. ۲۳ دسامبر ۲۰۲۶ به دستور مالک **۹ پوشه به آرشیو منتقل شد و ۳ پوشهٔ فهرست‌شده سر جایشان ماندند**. هیچ پوشه‌ای حذف نشد. حذف هر پوشه فقط با حفظ کامل اطلاعات منحصربه‌فرد و تأیید جداگانهٔ مالک مجاز است.

## مسیر واحد توسعه و هویت نسخه

- مسیر معتبر ادامه توسعه: `C:\Users\King-PC\AppData\Local\PakshoRecovery\candidate-0aa04be`
- HEAD: `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`
- tree: `e943950bd4f6e61df600f6fca4dcabc9b8f0068f`
- parent روی GitHub: `6dfa541333573bd401247bd428beee3623c91101`
- درخت تمیز، detached، origin رسمی `https://github.com/antigravity1344-code/my-mobile-app.git`
- checkout کم‌عمق است؛ هویت با زنجیره SHA و درخت تمیز اثبات می‌شود، نه با نام شاخه.
- مرجع محصول جدا از HEAD شاخه `main` است و همان `0aa04be` می‌ماند.

محیط مستقل احراز مرجع، جدا از توسعه: `C:\Users\King-PC\Documents\Codex\paksho-0aa04be-verify-20261222` روی detached تمیز `0aa04be`.

**وابستگی مهم:** `node_modules` محیط احراز مرجع یک junction به `...\Documents\Codex\paksho-pkota-independent-20261222\node_modules` است. مخزن بازیابی مستقل را جابه‌جا نکنید.

## منتقل‌شده‌ها: مسیر قبلی و جدید

مقصد: `C:\Users\King-PC\Paksho-Development-Archive\retired-checkouts-20261223` (در جدول: `ARCHIVE`).

| مسیر قبلی | مسیر جدید | HEAD | فایل پیش از انتقال |
|---|---|---|---|
| `C:\PKOTA-SERVER-995107` | `ARCHIVE\PKOTA-SERVER-995107` | Git خراب | 659 |
| `C:\Users\King-PC\AppData\Local\PakshoRecovery\review-49847259776-1` | `ARCHIVE\review-49847259776-1` | Git خراب | 50903 |
| `C:\pkdev` | `ARCHIVE\pkdev` | `b6600a1` | 2464 |
| `C:\pkdocs-dev` | `ARCHIVE\pkdocs-dev` | `54a8447` | 1383 |
| `C:\Users\King-PC\my-mobile-app-identity-docs-20261210` | `ARCHIVE\my-mobile-app-identity-docs-20261210` | `d065474` | 51561 |
| `C:\Users\King-PC\paksho-otp-staging-8e257cf` | `ARCHIVE\paksho-otp-staging-8e257cf` | `8e257cf` | 1844 |
| `C:\Users\King-PC\cleaning-mobile` | `ARCHIVE\cleaning-mobile` | `71c09c6` | 128857 |
| `C:\Users\King-PC\paksho-security-b67cf23` | `ARCHIVE\paksho-security-b67cf23` | `2cc28dd` | 51581 |
| `C:\Users\King-PC\paksho-security-phase3-2cc28dd` | `ARCHIVE\paksho-security-phase3-2cc28dd` | `7d35a4c` | 50884 |

- هر انتقال با `[System.IO.Directory]::Move` روی همان درایو انجام شد (rename، بدون کپی و حذف).
- مانیفست پیش از انتقال (تعداد فایل، بایت، HEAD و اثر `git status` هر پوشه): `ARCHIVE\_pre-move-manifest.json`.
- تطبیق پس از انتقال: HEAD و اثر `git status` هر ۹ پوشه برابر است. فایل و بایت `pkdev`، identity-docs و OTP staging با `robocopy /L` دقیقاً برابر مانیفست است. دو checkout امنیتی ۵۴ بایت بیشتر دارند، چون `git worktree repair` مسیر تازه را در فرادادهٔ Git نوشته است.
- بعضی مسیرهای داخل آرشیو از ۲۶۰ نویسه بلندترند. ابزارهای قدیمی ویندوز آن‌ها را نمی‌شمارند؛ برای شمارش `robocopy /L` به کار ببرید.
- `git worktree repair` برای سه worktree مخزن `my-mobile-app`، worktree دسکتاپ و worktree امنیتی اجرا شد. `git worktree prune` اجرا نشود.
- junction `ARCHIVE\pkdocs-dev\node_modules` هنوز به `C:\pkdev\node_modules` اشاره می‌کند و تا بازگردانی کار نمی‌کند. مقصد junction `pkdev` (در `%TEMP%\paksho-ui-a77ff96`) در دسترس نیست؛ junction OTP staging (به دسکتاپ) برقرار است.

## منتقل‌نشده‌ها و علت

| مسیر | علت | کار لازم |
|---|---|---|
| `C:\Users\King-PC\Desktop\my-mobile-app` (با `my-cleaning-site` داخل آن) | ویندوز انتقال را رد کرد: پوشه در حال استفاده است. Cursor دو worker آن را دوباره راه می‌اندازد. | مالک Cursor را کامل ببندد (یا این workspaceها را از workerها بردارد)، سپس دستور پایین اجرا شود. |
| `C:\PKOTA` | `android\keystore.properties` دارد (تنظیم امضای محرمانه). | تأیید صریح مالک برای جابه‌جایی. |
| `C:\Users\King-PC\my-mobile-app` | `android\keystore.properties` دارد (تنظیم امضای انتشار). | تأیید صریح مالک برای جابه‌جایی. |

فایل‌های کلید امضا که این دو تنظیم به آن‌ها اشاره می‌کنند بیرون از این پوشه‌ها هستند و دست نخوردند. محتوای هیچ رمزی خوانده یا چاپ نشد.

سایر پوشه‌های داخل `PakshoRecovery` (غیر از `review-49847259776-1` و candidate) جداگانه تعیین تکلیف نشده‌اند و دست نخوردند؛ یکی از آن‌ها پوشهٔ پشتیبان است. `my-cleaning-site` مخزن سایت تبلیغاتی پاک‌شو است، نه پروژه فروشگاه.

انتقال بعدی دسکتاپ (پس از بستن Cursor، در PowerShell):

```powershell
$a='C:\Users\King-PC\Paksho-Development-Archive\retired-checkouts-20261223'
[System.IO.Directory]::Move('C:\Users\King-PC\Desktop\my-mobile-app', "$a\Desktop-my-mobile-app")
git -C "$a\Desktop-my-mobile-app" worktree repair "$a\paksho-otp-staging-8e257cf"
```

پس از آن junction `node_modules` در OTP staging تا بازگردانی کار نمی‌کند.

## روش بازگردانی

1. مسیر قبلی نباید وجود داشته باشد.
2. `[System.IO.Directory]::Move('<مسیر جدید>', '<مسیر قبلی>')`
3. برای worktreeها پیوند Git را ترمیم کنید:
   - `pkdev`، `pkdocs-dev`، identity-docs: `git -C C:\Users\King-PC\my-mobile-app worktree repair <مسیر قبلی>`
   - OTP staging: `git -C C:\Users\King-PC\Desktop\my-mobile-app worktree repair C:\Users\King-PC\paksho-otp-staging-8e257cf`
   - امنیت: هر دو پوشه را برگردانید، سپس `git -C C:\Users\King-PC\paksho-security-b67cf23 worktree repair C:\Users\King-PC\paksho-security-phase3-2cc28dd`

## اثرات جانبی

- چهار worker پوشه‌های قدیمی (`my-mobile-app`، دسکتاپ، سایت داخل دسکتاپ و `C:\PKOTA`) متوقف شدند، ولی Cursor آن‌ها را دوباره راه انداخت. توقف پایدار نیاز به اقدام مالک در Cursor دارد.
- برای آزادکردن پوشهٔ دسکتاپ یک بار `adb kill-server` اجرا شد؛ سرور adb دوباره بالا آمد. قفل پوشه با آن رفع نشد.

## اطلاعات منحصربه‌فرد حفظ‌شده پیش از انتقال

نسخهٔ خصوصی خارج از GitHub در `C:\Users\King-PC\Paksho-Development-Archive\folder-disposition-20261223`:

- بستهٔ چهار کامیت دسکتاپ که روی GitHub نیستند: `af3c93a`، `1272017`، `2053f2b`، `3f3de2d`. بازیابی آزمایشی موفق. SHA-256 بسته: `4CD6B1B67AAC6512B6F693D83B04FCFC375E25BE68E9B6EBDA00B802DE1832A6`
- patch فایل‌های tracked تغییرکرده در `patches-utf8` (پوشهٔ `patches` با کدگذاری UTF-16 قابل اعمال نیست)
- کپی شواهد تصویری/لاگ ثبت‌نشدهٔ پوشه قرنطینه
- `.env` و کلیدها کپی نشدند؛ `.env`های داخل هر پوشه همراه همان پوشه می‌مانند.

## سلامت پس از انتقال

- candidate: HEAD `0aa04be`، tree `e943950`، درخت تمیز.
- محیط احراز مرجع: `0aa04be`، تمیز، `node_modules` در دسترس.
- runner `actions.runner.antigravity1344-code-laptop-control.LENOVO-YOGA370`: Running.
- ثبت پنج‌دقیقه‌ای: snapshot `2026-12-23T01-55Z` (پس از انتقال) HEAD `0aa04be` و درخت تمیز؛ نتیجهٔ وظیفه ۰.

پوشه‌های عملیاتی که سر جایشان می‌مانند: `paksho-backups`، `Paksho-Release-Archive`، `Paksho-Activity-Archive`، `Paksho-Journal-Exchange`، `PakshoProxy`، `paksho-secrets`، `Documents\Paksho-release-key`.
