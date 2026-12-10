# مرحله دوم امنیت — ارزیابی پیش از اصلاح

مبنای شاخه: afc76b929708fdddf255c8baee6bb3fd17aae2dd
شاخه مستقل: security/dependabot-followup-afc76b9
هیچ وابستگی یا کد اجرایی در این مرحله تغییر نکرده است.

## هشدارهای رسمی باز
- #24 zod — GHSA-mrhx-c7xc-m3w5 — High — نسخه اصلاحی 4.6.6 — transitive، package-lock.json، درخواست‌کننده مستقیم در زنجیره: @expo/cli@57.0.21 با بازه ^3.25.76. نسخه 4 از محدوده semver فعلی خارج است؛ ارتقای مستقیم یا override فعلاً ناسازگار و اثبات‌نشده است.
- #1 uuid — GHSA-w5hq-g745-h8pq — Moderate — نسخه اصلاحی 11.1.1 — transitive، package-lock.json، xcode@3.0.1 درخواست ^7.0.3. نیازمند بررسی xcode و API/CommonJS مصرف‌کننده‌ها؛ ارتقای اجباری uuid انجام نشود.
- #39 minimatch — GHSA-g3hv-75wg-m249 — Moderate — نسخه اصلاحی 11.0.1 — transitive، package-lock.json، minimatch@10.2.6 زیر glob@13.0.7 و ابزارهای توسعه.
- #54 minimatch — GHSA-c859-jr93-m5j4 — Moderate — نسخه اصلاحی 11.0.8 — همان زنجیره minimatch@10.2.6؛ باید بالاترین حداقل اصلاحی 11.0.8 لحاظ شود.
- #51 glob — GHSA-qxr8-q827-836c — Moderate — نسخه اصلاحی 14.0.6 — transitive، package-lock.json؛ @expo/cli، @expo/config، @expo/config-plugins، @expo/fingerprint، @expo/metro-config و expo-updates نسخه glob با بازه ^13.0.0 می‌خواهند.
- #63 glob — GHSA-c6wh-w8c3-cv3g — Moderate — نسخه اصلاحی 14.0.6 — همان زنجیره glob@13.0.7.

## ارزیابی سازگاری اولیه
- zod 4.6.6: ناسازگار با بازه اعلام‌شده ^3.25.76 در @expo/cli فعلی. گزینه امن: بررسی انتشار سازگار Expo CLI/SDK یا نسخه رفع‌شده zod 3 در صورت وجود؛ تا آن زمان بدون override.
- glob 14.0.6: از نظر Node اعلام‌شده (18، 20، >=22) قابل اجراست، اما تغییر major است و زنجیره Expo فعلی ^13 را نمی‌پذیرد. نسخه glob14 به minimatch ^11.0.5 و path-scurry ^3.0.0 متکی است. ارتقای هماهنگ Expo یا override فقط پس از ماتریس سازگاری و آزمون.
- minimatch 11.0.8: تغییر major نسبت به 10.2.6؛ با glob13 که ^10.2.2 می‌خواهد سازگار نیست. احتمالاً همراه glob14 قابل حل است، نه به‌صورت override مستقل.
- uuid 11.1.1: تغییر major از uuid7 موردنیاز xcode@3.0.1 (^7.0.3). باید زنجیره xcode و نسخه‌های مصرف‌کننده، CJS/ESM و APIهای مورد استفاده بررسی شود.

## آزمون‌های لازم پس از تأیید برنامه
1. npm ls و بررسی lockfile برای نبود نسخه آسیب‌پذیر و عدم invalid/overridden dependency.
2. Expo doctor و expo install --check با نسخه SDK/React Native فعلی.
3. TypeScript، lint و کل 590 تست Vitest بدون کاهش پوشش.
4. 500 تست سرور و آزمون‌های integration/e2e موجود.
5. آزمون‌های هدفمند regression برای Zod array memory pressure، glob ignore/root brace handling، minimatch escape/brace expansion و UUID buffer bounds.
6. پنج کنترل اجباری GitHub: regression, governance, secret scan, customer release preflight, worker release preflight.

هیچ ارتقای عمده، override اجباری، APK، تغییر سرور عملیاتی، کلید امضا، پایگاه‌داده یا پروژه فروشگاه در این مرحله انجام نشده است.
