/**
 * منطق قیمت‌گذاری نمایشی سطح نظافتچی‌ها (قانون ۱)
 * هزینه خدمات سطح متوسط و VIP بین ۳۰ تا ۴۰٪ بیشتر از سطح معمولی است.
 * کمیسیون از این helper خوانده نمی‌شود؛ مرجع کمیسیون سیاست سرور است.
 */
import type { CleanerTier } from '../types/cleaner';
import { CLEANER_TIER_PRICE_MULTIPLIER } from '../types/cleaner';

export interface TieredPriceResult {
  /** مبلغ پایه (سطح معمولی) */
  basePrice: number;
  tier: CleanerTier;
  /** مبلغ نهایی پس از ضریب سطح */
  finalPrice: number;
  /** درصد افزایش نسبت به سطح معمولی */
  upliftRate: number;
}

export const getTierUpliftRate = (tier: CleanerTier): number =>
  CLEANER_TIER_PRICE_MULTIPLIER[tier] - 1;

export const calculateTieredPrice = (
  basePrice: number,
  tier: CleanerTier,
): TieredPriceResult => {
  const finalPrice = Math.round(basePrice * CLEANER_TIER_PRICE_MULTIPLIER[tier]);

  return {
    basePrice,
    tier,
    finalPrice,
    upliftRate: getTierUpliftRate(tier),
  };
};

/**
 * بررسی سازگاری ضریب سطح با بازه تجاری مصوب (۳۰ تا ۴۰٪ برای سطوح بالاتر از معمولی).
 * برای تست و نگهداری؛ در اجرای فرآیند به‌صورت خودکار رعایت می‌شود.
 */
export const isTierUpliftWithinPolicy = (tier: CleanerTier): boolean => {
  if (tier === 'STANDARD') return CLEANER_TIER_PRICE_MULTIPLIER[tier] === 1;
  const rate = getTierUpliftRate(tier);
  return rate >= 0.3 && rate <= 0.4;
};
