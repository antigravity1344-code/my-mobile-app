# تعیین تکلیف پوشه‌های پاک‌شو — ۲۳ دسامبر ۲۰۲۶

این سند مسیر واحد توسعه و وضعیت آرشیو را ثبت می‌کند. هیچ پوشه‌ای در این مرحله جابه‌جا، حذف، تعمیر یا بازنویسی نشد. حذف هر پوشه فقط پس از حفظ کامل اطلاعات منحصربه‌فرد و تأیید مالک مجاز است.

## مسیر واحد توسعه و هویت نسخه

- مسیر معتبر ادامه توسعه: `C:\Users\King-PC\AppData\Local\PakshoRecovery\candidate-0aa04be`
- HEAD: `0aa04be1d1e0ce0e800e929475d8995fa72f4d31`
- tree: `e943950bd4f6e61df600f6fca4dcabc9b8f0068f`
- parent روی GitHub: `6dfa541333573bd401247bd428beee3623c91101`
- درخت تمیز، detached، origin رسمی `https://github.com/antigravity1344-code/my-mobile-app.git`
- checkout کم‌عمق است؛ هویت با زنجیره SHA و درخت تمیز اثبات می‌شود، نه با نام شاخه.
- ثبت پنج‌دقیقه‌ای زنده همین مسیر را می‌خواند. snapshot `2026-12-23T01-15Z` در `2026-12-23T01:17:37.493Z` HEAD `0aa04be` و درخت تمیز را ثبت کرد.
- GitHub پیش‌فرض: `main` روی `80f6bf731d5622e3bb9a35e43d574aa8b7d97d70`. مرجع محصول جدا از HEAD شاخه `main` است و همان `0aa04be` می‌ماند.

محیط مستقل احراز مرجع، جدا از توسعه: `C:\Users\King-PC\Documents\Codex\paksho-0aa04be-verify-20261222` روی detached تمیز `0aa04be`.

## نقش پوشه‌ها

| نقش | مسیر | وضعیت زنده ۲۳ دسامبر |
|---|---|---|
| توسعه واحد | `...\PakshoRecovery\candidate-0aa04be` | تمیز، `0aa04be`، journal فعال |
| احراز مرجع | `...\paksho-0aa04be-verify-20261222` | تمیز، detached `0aa04be` |
| تاریخی آسیب‌دیده | `C:\PKOTA` | Git خراب؛ `.git` به worktree مفقود `PAKSHO_TEST_ONLY_20261211` |
| تاریخی آسیب‌دیده | `C:\PKOTA-SERVER-995107` | همان خطای Git |
| تاریخی آسیب‌دیده | `...\PakshoRecovery\review-49847259776-1` | همان خطای Git |
| بازیابی مستقل | `...\paksho-pkota-independent-20261222` | `91656f6` با فایل محلی؛ نامزد محصول نیست |
| قرنطینه | `C:\Users\King-PC\my-mobile-app` | شاخه آرشیوی، ۸۴ مورد dirty/untracked |
| worktree قرنطینه | `C:\pkdev` | سه فایل Android تغییرکرده |
| worktree قرنطینه | `C:\pkdocs-dev` | `worker-dev-screen.png` ثبت‌نشده |
| worktree قرنطینه | `...\my-mobile-app-identity-docs-20261210` | تمیز روی `d065474`؛ remote شاخه حذف شده |
| دسکتاپ کهنه | `C:\Users\King-PC\Desktop\my-mobile-app` | `main`، ۴ کامیت جلو، ۲۳۲ عقب؛ `.env` محلی دارد |
| سایت داخل دسکتاپ | `...\Desktop\my-mobile-app\my-cleaning-site` | dirty؛ پروژه فروشگاه/سایت جدا |
| پروژه قدیمی | `C:\Users\King-PC\cleaning-mobile` | مخزن جدا، dirty |
| OTP staging | `...\paksho-otp-staging-8e257cf` | worktree دسکتاپ، detached تمیز `8e257cf` |
| امنیت | `...\paksho-security-b67cf23` و `...\paksho-security-phase3-2cc28dd` | checkoutهای جدا |
| مستندات مسیر | `...\paksho-integration-docs-20261222` | شاخه `cursor/paksho-recovery-docs-path-roles-93ac` |

پوشه‌های عملیاتی که آرشیو توسعه نیستند و باید سر جایشان بمانند: `paksho-backups`، `Paksho-Release-Archive`، `Paksho-Activity-Archive`، `Paksho-Journal-Exchange`، `PakshoProxy`، `paksho-secrets`، `Documents\Paksho-release-key`.

## اطلاعات منحصربه‌فرد حفظ‌شده پیش از هر انتقال

نسخهٔ خصوصی خارج از GitHub در `C:\Users\King-PC\Paksho-Development-Archive\folder-disposition-20261223`:

- بستهٔ چهار کامیت دسکتاپ که روی GitHub نیستند: `af3c93a`، `1272017`، `2053f2b`، `3f3de2d`. `git bundle verify` موفق. SHA-256 بسته: `4CD6B1B67AAC6512B6F693D83B04FCFC375E25BE68E9B6EBDA00B802DE1832A6`
- patch فایل‌های tracked تغییرکرده برای قرنطینه، `pkdev`، مخزن بازیابی، `cleaning-mobile` و سایت دسکتاپ
- کپی شواهد تصویری/لاگ ثبت‌نشدهٔ پوشه قرنطینه
- `.env` و کلیدها کپی نشدند

اصل پوشه‌ها دست‌نخورده ماند.

## وابستگی فعال که انتقال را فعلاً متوقف می‌کند

- وظیفه `Paksho-Activity-Journal-5min` به candidate وابسته است.
- وظیفه `Paksho Backup Pull` به `paksho-backups` وابسته است.
- workerهای Cursor به `my-mobile-app`، `Desktop\my-mobile-app`، سایت داخل دسکتاپ و `C:\PKOTA` وصل‌اند.
- `C:\pkdev`، `C:\pkdocs-dev` و identity-docs به `.git` پوشه قرنطینه وابسته‌اند.
- OTP staging به `.git` پوشه دسکتاپ وابسته است.

## طرح انتقال به آرشیو غیرعملیاتی

مقصد پیشنهادی پس از تأیید مالک: `C:\Users\King-PC\Paksho-Development-Archive\retired-checkouts-20261223`

ترتیب اجباری:
1. workerهای Cursor و هر Metro/سرور محلی وابسته به مسیر مبدأ بسته شوند.
2. اطلاعات منحصربه‌فرد دوباره با مبدأ تطبیق داده شود.
3. فقط پوشه‌های غیرعملیاتی فهرست بالا، بدون حذف، به مقصد آرشیو منتقل شوند.
4. مسیرهای عملیاتی، candidate، verify، پشتیبان، انتشار، journal و کلیدها جابه‌جا نشوند.
5. پس از انتقال، وجود مبدأ خالی و سلامت مقصد ثبت شود.
6. حذف نسخه مبدأ فقط با تأیید جداگانه مالک.

تا آن تأیید، همه پوشه‌ها در محل فعلی حفظ می‌شوند.
