/** شکل کاربر عمومی که سرور (publicUser) برمی‌گرداند. */
export interface ApiUser {
  id: string;
  phone: string;
  role: 'CUSTOMER' | 'WORKER' | string;
  status: string;
  isProfileComplete: boolean;
  name: string;
  birthDate: string;
  avatar: string;
  address: string;
  city: string;
  skills: string[];
  addresses: string[];
  savedAddresses: unknown[];
  createdAt?: string;
}

/** نمای مدیر از کاربر (فیلدهای حساس masked). */
export interface ApiAdminUser extends ApiUser {
  nationalIdMasked: string;
  bankShebaMasked: string;
  hasNationalId: boolean;
  hasBankSheba: boolean;
  hasIdDoc: boolean;
}

export interface ApiOrderExtension {
  rate: number;
  version: string;
  approvedHours: number;
  total: number;
  pending: { id: string; amount: number; total: number } | null;
  lastStatus: "pending" | "approved" | "denied" | "expired" | null;
  canRequest: boolean;
}

export interface ApiOrderRatings {
  customerRating?: number;
  customerComment?: string;
  customerTags?: string[];
  cleanerId?: string;
  ratedAt?: string;
}

/** سفارش همان‌طور که در server/db.json ذخیره و برگردانده می‌شود. */
export interface ApiCompletion {
  requestId: string;
  status: 'pending' | 'disputed' | 'completed' | 'rejected';
  mode: 'customer_confirmation' | 'worker_only';
  actualHours: number | null;
  finalAmount: number;
  policyVersion: number;
}

export interface ApiOrder {
  /** وضعیت قیمت از سرور (docs/PLAN-server-owned-price-status.fa.md). نسخه‌های قدیمی سرور ندارند. */
  extension?: ApiOrderExtension | null;
  minimumBaseAmount?: number;
  publicTierBadge?: { tier: 'silver' | 'gold' | 'gold_plus'; label: string; summary?: string };
  priceStatus?: { status: 'locked'; lockedAmount: number } | { status: 'hourly_pending' } | { status: 'unknown' } | null;
  completion?: ApiCompletion | null;
  completionAcceptanceKey?: string | null;
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAvatar: string;
  serviceTitle: string;
  serviceId?: string | null;
  directRequestWorkerId?: string | null;
  requestedWorkerTier?: string | null;
  durationHours?: number | null;
  genderPreference?: 'FEMALE' | 'MALE' | 'NO_PREFERENCE' | string | null;
  serviceOptions?: Record<string, string | number | boolean> | null;
  addressNotes?: string | null;
  recurringFrequency?: 'ONE_TIME' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | string | null;
  customerTier?: 'NEW' | 'SILVER' | 'GOLD' | 'VIP' | string | null;
  pricing?: {
    subtotal?: number;
    earlyBirdDiscountRate?: number;
    earlyBirdDiscountAmount?: number;
    tierDiscountRate?: number;
    tierDiscountAmount?: number;
    recurringDiscountRate?: number;
    recurringDiscountAmount?: number;
    discountRate?: number;
    discountAmount?: number;
    recurringDiscountDeferred?: boolean;
    total?: number;
    currencyUnit?: string;
  } | null;
  address: string;
  orderLocation?: { latitude: number; longitude: number } | null;
  date: string;
  dateLabel?: string | null;
  dateKey?: string | null;
  agreedStartAt?: string | null;
  time: string;
  price: number;
  /** Stored order currency exposed without the customer's pricing breakdown. */
  currencyUnit?: string;
  notes?: string;
  status: string;
  paymentStatus?: string;
  paymentMethod?: string;
  cleanerId: string | null;
  cleanerName: string | null;
  cleanerAvatar: string | null;
  cleanerPhone?: string | null;
  createdAt: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  ratings?: ApiOrderRatings;
  /** Customer-only pending start verification question. */
  startPrompt?: 'confirm_report' | 'ask_started' | null;
  /** Reference to the exact customer-only question shown, not a replacement question. */
  startPromptEventId?: string | null;
  /** Worker-only flag provided after assignment. */
  startReported?: boolean;
  startStatus?: string | null;
  startAcceptanceKey?: string | null;
}

export interface ApiAdminStats {
  totalCustomers: number;
  totalWorkers: number;
  pendingWorkersCount: number;
  totalOrders: number;
  pendingOrdersCount: number;
  acceptedOrdersCount: number;
  completedOrdersCount: number;
  totalRevenue: number;
}
