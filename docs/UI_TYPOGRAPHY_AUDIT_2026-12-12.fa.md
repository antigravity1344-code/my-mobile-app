# گزارش بررسی سراسری تایپوگرافی — ۱۲ دسامبر ۲۰۲۶

## محدوده و نقطه بازگشت
- مبنای main: 1bc13af449d731d4841090dcc7a6b4bd83ec61f8.
- نقطه بازگشت قبل از تکمیل: backup/typography-before-review-20261212، SHA 91e619483eafaba056d3bd11fac775b75fed469c.
- شاخه اصلاح: fix/global-persian-typography-20261212؛ PR #56. اصلاح شبا از PR #54 نیز در این شاخه حفظ شده است؛ هنگام ادغام از دوباره‌کاری/تعارض خودداری شود.
- پیمایش ساختاری فایل‌های TSX زیر src و دو ورودی App.customer.tsx و App.worker.tsx؛ فایل‌های آزمون TSX مستثنا. هر محل JSX Text دسته‌بندی شده، نه هر نمونه پویا روی گوشی.

## نتیجه پیمایش
- 80 فایل پیمایش شد؛ 52 فایل دارای Text مستقیم با نقش صریح، 28 فایل بدون Text مستقیم (از جمله مؤلفه مشترک که NativeText دارد).
- تعداد محل‌های JSX Text: 834. عنوان مستقل: 183؛ متن توضیحی: 250؛ عنوان آیکون‌دار: 30؛ داده/کنترل با حفظ تراز: 371.

| فایل | عنوان | توضیح | عنوان آیکون‌دار | حفظ تراز |
|---|---:|---:|---:|---:|
| src/components/booking/AddressCityPicker.tsx | 2 | 4 | 0 | 3 |
| src/components/booking/BookingMapPicker.tsx | 1 | 6 | 0 | 10 |
| src/components/booking/NativeBookingWizard.tsx | 23 | 24 | 1 | 37 |
| src/components/booking/PricingTable.tsx | 2 | 1 | 0 | 2 |
| src/components/booking/StaircaseForm.tsx | 3 | 1 | 0 | 5 |
| src/components/native/CustomerAuthScreen.tsx | 2 | 3 | 3 | 3 |
| src/components/native/CustomerHomeScreen.tsx | 7 | 8 | 0 | 10 |
| src/components/native/CustomerOnboardingModal.tsx | 4 | 2 | 1 | 1 |
| src/components/native/CustomerTabBar.tsx | 0 | 0 | 0 | 1 |
| src/components/native/NativeAppContainer.tsx | 0 | 1 | 0 | 2 |
| src/components/native/NativeAuthScreen.tsx | 3 | 2 | 3 | 5 |
| src/components/native/NativeWorkerPortal.tsx | 4 | 10 | 3 | 25 |
| src/components/native/RealUiPreview.tsx | 2 | 2 | 0 | 6 |
| src/components/native/SourceIdentityBadge.tsx | 0 | 0 | 0 | 2 |
| src/components/native/WorkerAddressScreen.tsx | 6 | 10 | 0 | 4 |
| src/components/native/WorkerAuthScreen.tsx | 2 | 3 | 3 | 3 |
| src/components/native/WorkerAvailableOrder.tsx | 3 | 5 | 0 | 15 |
| src/components/native/WorkerBankDetailsScreen.tsx | 6 | 9 | 0 | 3 |
| src/components/native/WorkerComplianceScreen.tsx | 7 | 12 | 1 | 6 |
| src/components/native/WorkerHomeCardScreens.tsx | 8 | 13 | 0 | 26 |
| src/components/native/WorkerHomeScreen.tsx | 4 | 10 | 1 | 16 |
| src/components/native/WorkerIncomeReportNativePanel.tsx | 2 | 3 | 0 | 6 |
| src/components/native/WorkerOffersScreen.tsx | 8 | 8 | 0 | 11 |
| src/components/native/WorkerOnboardingScreen.tsx | 10 | 11 | 2 | 16 |
| src/components/native/WorkerServiceAreaScreen.tsx | 3 | 6 | 0 | 6 |
| src/components/native/WorkerTabBar.tsx | 0 | 0 | 0 | 2 |
| src/components/native/WorkerWalletNativePanel.tsx | 3 | 8 | 0 | 14 |
| src/features/cleaners/components/CleanerCard.tsx | 1 | 1 | 0 | 7 |
| src/features/cleaners/components/CleanerDetailModal.tsx | 2 | 5 | 0 | 6 |
| src/features/cleaners/components/CleanerFilterTabs.tsx | 0 | 0 | 0 | 2 |
| src/features/cleaners/components/CleanerSignupModal.tsx | 1 | 5 | 2 | 1 |
| src/features/cleaners/components/CleanersScreen.tsx | 4 | 2 | 0 | 3 |
| src/features/cleaners/components/EmptyCleanersState.tsx | 1 | 1 | 0 | 1 |
| src/features/customerRequests/CustomerRequestScreen.tsx | 9 | 6 | 0 | 5 |
| src/features/customerRequests/WorkerCustomerRequests.tsx | 2 | 4 | 0 | 1 |
| src/features/notifications/NativeNotificationsScreen.tsx | 2 | 5 | 0 | 2 |
| src/features/offers/CustomerOffersScreen.tsx | 2 | 6 | 0 | 4 |
| src/features/orders/components/EmptyOrdersState.tsx | 1 | 1 | 0 | 2 |
| src/features/orders/components/OrderCard.tsx | 1 | 1 | 0 | 13 |
| src/features/orders/components/OrderDetailModal.tsx | 8 | 16 | 3 | 40 |
| src/features/orders/components/OrderFilterTabs.tsx | 0 | 0 | 0 | 2 |
| src/features/orders/components/OrderRatingModal.tsx | 4 | 2 | 1 | 7 |
| src/features/orders/components/OrdersScreen.tsx | 6 | 4 | 0 | 6 |
| src/features/orders/components/OrderStatusBadge.tsx | 0 | 0 | 0 | 1 |
| src/features/orders/components/OrderTrackingTimeline.tsx | 0 | 1 | 1 | 1 |
| src/features/orders/components/OrderTrialPayment.tsx | 1 | 4 | 0 | 1 |
| src/features/profile/components/NativeAddressManagerModal.tsx | 8 | 1 | 0 | 1 |
| src/features/profile/components/NativeProfileScreen.tsx | 4 | 11 | 4 | 11 |
| src/features/support/components/NativeSupportScreen.tsx | 7 | 9 | 1 | 7 |
| src/theme/primitives.tsx | 2 | 1 | 0 | 3 |
| App.customer.tsx | 1 | 1 | 0 | 2 |
| App.worker.tsx | 1 | 1 | 0 | 2 |

## سایر فایل‌های پیمایش‌شده (بدون JSX Text مستقیم)
- src/components/booking/AddressLocationSelector.tsx
- src/components/booking/BookingWizardContainer.tsx
- src/components/booking/DateTimeSelector.tsx
- src/components/booking/ServiceSelector.tsx
- src/components/booking/StaircaseWebForm.tsx
- src/components/dashboard/AdminPanelScreen.tsx
- src/components/dashboard/HomeScreen.tsx
- src/components/dashboard/OrdersScreen.tsx
- src/components/dashboard/ProfileScreen.tsx
- src/components/dashboard/SpecialistPortalScreen.tsx
- src/components/dashboard/WorkerIncomeReportPanel.tsx
- src/components/dashboard/WorkerWalletPanel.tsx
- src/components/native/BottomSheetModal.tsx
- src/components/native/icons/CustomerIcons.tsx
- src/components/native/MapWorkerPilot.tsx
- src/components/native/NativeCustomerApp.tsx
- src/components/native/NativeWorkerApp.tsx
- src/components/native/WorkerMainShell.tsx
- src/context/BookingContext.tsx
- src/context/WorkerBookingContext.tsx
- src/features/auth/components/MobileAuthModal.tsx
- src/features/cleaners/components/CleanersFeature.tsx
- src/features/cleaners/context/CleanersContext.tsx
- src/features/orders/context/OrdersContext.tsx
- src/features/profile/components/AddressManagerModal.tsx
- src/features/profile/components/ProfileScreen.tsx
- src/features/profile/context/ProfileContext.tsx
- src/theme/AppText.tsx

## پذیرش
- نقش‌های صریح و قانون مشترک در کد اعمال شده‌اند. داده‌های بانکی، OTP، API، منطق سفارش و مالی، سرور عملیاتی و پروژه فروشگاه تغییر نکرده‌اند.
- این گزارش شمارش ساختاری و بازبینی کد است؛ اجرای بصری همه مسیرهای پویا، اندازه‌گیری واقعی سطرها و رفتار اندروید روی گوشی هنوز انجام نشده است. نتیجه پذیرش نهایی فقط در Release ثبت شود.
- هیچ APK یا Debug جدید ساخته نشده. ادغام پس از کنترل‌های CI، بازبینی مستقل و مجوز مالک.

## نتایج آزمون نهایی محلی — ۱۳ دسامبر ۲۰۲۶

- اجرای نخست مجموعه کامل: ۵۹۰ موفق و ۷ ناموفق، در ۶ فایل. علت: شش تطبیق رشته‌ای JSX با ساختار قبلی و یک mock فاقد StyleSheet.flatten. این موارد با ساختار جدید هماهنگ شدند؛ کنترل‌های قبلی حذف نشدند.
- بازآزمون شش فایل: ۲۰ از ۲۰ موفق.
- npm test: ۵۹۷ از ۵۹۷ آزمون در ۱۱۴ از ۱۱۴ فایل موفق.
- TypeScript: موفق؛ ESLint: صفر خطا و ۱۶ هشدار؛ git diff --check با تنظیم CRLF ویندوز: موفق.
- پذیرش بصری در دستگاه واقعی و کنترل CI روی آخرین Commit هنوز باقی است؛ این موفقیت به معنی تایید نمایش همه صفحات در Release نیست.
