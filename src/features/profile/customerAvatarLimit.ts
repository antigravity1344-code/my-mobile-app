import policy from '../../../server/customerAvatarPolicy.json';
export const customerAvatarFitsLimit = (dataUri: string): boolean => dataUri.length <= policy.maxDataUriChars;
export const CUSTOMER_AVATAR_TOO_LARGE = 'حجم عکس پس از آماده‌سازی باید حداکثر حدود ۳۰۰ کیلوبایت باشد. لطفاً عکس کوچک‌تری انتخاب کنید.';
