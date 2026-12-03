'use strict';

const fs = require('fs');
const { STAIR_SERVICE, ADDONS, calculateStaircase } = require('./staircase');

const MODELS = new Set(['hourly', 'fixed', 'count', 'area']);
const PRICING_MODES = new Set(['units', 'mattress_seat']);

class TariffError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TariffError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new TariffError(code, message);
}

function assertSafeInteger(value, code, message) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) fail(code, message);
}

function mulDivHalfUp(amount, numerator, denominator) {
  const divisor = BigInt(denominator);
  if (divisor <= 0n) fail('CALCULATION_INVALID', 'محاسبه نامعتبر است.');
  const product = BigInt(amount) * BigInt(numerator);
  const negative = product < 0n;
  const magnitude = negative ? -product : product;
  const rounded = (magnitude + divisor / 2n) / divisor;
  const result = negative ? -rounded : rounded;
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  if (result > max || result < -max)
    fail('CALCULATION_INVALID', 'محاسبه از محدوده عدد صحیح خارج شد.');
  return Number(result);
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function parseInstant(value, code) {
  if (typeof value !== 'string' || value.trim() === '') fail(code, 'زمان اعتبار تعرفه معتبر نیست.');
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) fail(code, 'زمان اعتبار تعرفه معتبر نیست.');
  return ms;
}

function listOrEmpty(value, message) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail('TARIFF_INVALID', message);
  return value;
}

function copyAdjustments(service) {
  const surcharges = listOrEmpty(service.surcharges, 'هزینه جانبی تعرفه معتبر نیست.');
  const factors = listOrEmpty(service.factors, 'ضریب تعرفه معتبر نیست.');
  const discounts = listOrEmpty(service.discounts, 'تخفیف تعرفه معتبر نیست.');
  let discountBps = 0;
  const copiedSurcharges = surcharges.map((item) => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      item.id.trim() === '' ||
      typeof item.optionId !== 'string' ||
      item.optionId.trim() === ''
    ) {
      fail('TARIFF_INVALID', 'هزینه جانبی تعرفه معتبر نیست.');
    }
    assertSafeInteger(item.amount, 'TARIFF_INVALID', 'مبلغ هزینه جانبی باید عدد صحیح باشد.');
    if (item.amount < 0) fail('TARIFF_INVALID', 'مبلغ هزینه جانبی منفی است.');
    return { id: item.id, optionId: item.optionId, amount: item.amount };
  });
  const copiedFactors = factors.map((item) => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      item.id.trim() === '' ||
      typeof item.optionId !== 'string' ||
      item.optionId.trim() === ''
    ) {
      fail('TARIFF_INVALID', 'ضریب تعرفه معتبر نیست.');
    }
    assertSafeInteger(item.basisPoints, 'TARIFF_INVALID', 'ضریب تعرفه باید عدد صحیح باشد.');
    if (item.basisPoints < 0) fail('TARIFF_INVALID', 'ضریب تعرفه منفی است.');
    const equals = Object.prototype.hasOwnProperty.call(item, 'equals') ? item.equals : true;
    if (!isOptionValue(equals)) fail('TARIFF_INVALID', 'شرط ضریب تعرفه معتبر نیست.');
    return { id: item.id, optionId: item.optionId, equals, basisPoints: item.basisPoints };
  });
  const copiedDiscounts = discounts.map((item) => {
    if (!item || typeof item.id !== 'string' || item.id.trim() === '')
      fail('TARIFF_INVALID', 'تخفیف تعرفه معتبر نیست.');
    assertSafeInteger(item.basisPoints, 'TARIFF_INVALID', 'تخفیف تعرفه باید عدد صحیح باشد.');
    if (item.basisPoints < 0 || item.basisPoints > 10000)
      fail('TARIFF_INVALID', 'تخفیف تعرفه خارج از محدوده است.');
    if (
      item.optionId != null &&
      (typeof item.optionId !== 'string' || item.optionId.trim() === '')
    ) {
      fail('TARIFF_INVALID', 'شرط تخفیف تعرفه معتبر نیست.');
    }
    discountBps += item.basisPoints;
    return { id: item.id, optionId: item.optionId || null, basisPoints: item.basisPoints };
  });
  if (discountBps > 10000) fail('TARIFF_INVALID', 'مجموع تخفیف‌های یک خدمت از کل مبلغ بیشتر است.');
  return { surcharges: copiedSurcharges, factors: copiedFactors, discounts: copiedDiscounts };
}

function hourlyBaseRate(service) {
  return Math.max(service.rate, Math.ceil((service.minCharge ?? 0) / (service.minQuantity ?? 1)));
}

function validatePolicy(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    fail('TARIFF_INVALID', 'سیاست تعرفه معتبر نیست.');
  if (typeof raw.companyId !== 'string' || raw.companyId.trim() === '')
    fail('TARIFF_INVALID', 'شناسه شرکت در پیکربندی استقرار نیست.');
  if (typeof raw.currencyUnit !== 'string' || raw.currencyUnit.trim() === '')
    fail('TARIFF_INVALID', 'واحد پولی تعرفه مشخص نیست.');
  if (!Array.isArray(raw.versions)) fail('TARIFF_INVALID', 'نسخه‌های تعرفه مشخص نیستند.');
  const seen = new Set();
  const versions = raw.versions.map((version) => {
    if (!version || typeof version.id !== 'string' || version.id.trim() === '')
      fail('TARIFF_INVALID', 'شناسه نسخه تعرفه معتبر نیست.');
    if (seen.has(version.id)) fail('TARIFF_INVALID', 'شناسه نسخه تعرفه تکراری است.');
    seen.add(version.id);
    if (version.status !== 'published' && version.status !== 'draft')
      fail('TARIFF_INVALID', 'وضعیت نسخه تعرفه معتبر نیست.');
    const validFrom = parseInstant(version.validFrom, 'TARIFF_INVALID');
    const validTo =
      version.validTo == null ? null : parseInstant(version.validTo, 'TARIFF_INVALID');
    if (validTo != null && validTo <= validFrom)
      fail('TARIFF_INVALID', 'بازه اعتبار نسخه تعرفه نامعتبر است.');
    if (
      !version.services ||
      typeof version.services !== 'object' ||
      Array.isArray(version.services)
    ) {
      fail('TARIFF_INVALID', 'خدمات تعرفه معتبر نیستند.');
    }
    const services = Object.create(null);
    for (const serviceId of Object.keys(version.services)) {
      const service = Object.hasOwn(version.services, serviceId)
        ? version.services[serviceId]
        : undefined;
      if (!serviceId || !service || typeof service !== 'object' || Array.isArray(service))
        fail('TARIFF_INVALID', 'خدمت تعرفه معتبر نیست.');
      if (!MODELS.has(service.model)) fail('TARIFF_INVALID', 'مدل محاسبه تعرفه معتبر نیست.');
      assertSafeInteger(service.rate, 'TARIFF_INVALID', 'نرخ تعرفه باید عدد صحیح باشد.');
      if (service.rate < 0) fail('TARIFF_INVALID', 'نرخ تعرفه منفی است.');
      if (service.minCharge != null) {
        assertSafeInteger(service.minCharge, 'TARIFF_INVALID', 'حداقل مبلغ باید عدد صحیح باشد.');
        if (service.model !== 'hourly' || service.minCharge < 0) {
          fail('TARIFF_INVALID', 'حداقل مبلغ فقط برای تعرفهٔ ساعتی مجاز است.');
        }
      }
      if (service.minQuantity != null) {
        assertSafeInteger(service.minQuantity, 'TARIFF_INVALID', 'حداقل مقدار باید عدد صحیح باشد.');
        if (service.minQuantity < 1) fail('TARIFF_INVALID', 'حداقل مقدار نامعتبر است.');
      }
      if (service.maxQuantity != null) {
        assertSafeInteger(
          service.maxQuantity,
          'TARIFF_INVALID',
          'حداکثر مقدار باید عدد صحیح باشد.',
        );
        if (service.minQuantity != null && service.maxQuantity < service.minQuantity) {
          fail('TARIFF_INVALID', 'بازه مقدار خدمت نامعتبر است.');
        }
      }
      if (service.extraHourlyRate != null) {
        assertSafeInteger(
          service.extraHourlyRate,
          'TARIFF_INVALID',
          'دستمزد ساعت اضافه باید عدد صحیح باشد.',
        );
        if (service.model !== 'hourly' || service.extraHourlyRate <= hourlyBaseRate(service)) {
          fail('TARIFF_INVALID', 'دستمزد ساعت اضافه باید از نرخ مؤثر ساعتی بیشتر باشد.');
        }
      }
      // exemptFromTierLock: خدمتی که قفل سطح متخصص روی آن اعمال نمی‌شود (مثلاً راه‌پله). پیش‌فرض خاموش.
      if (service.exemptFromTierLock != null && typeof service.exemptFromTierLock !== 'boolean') {
        fail('TARIFF_INVALID', 'پرچم معافیت از قفل سطح باید درست یا نادرست باشد.');
      }
      // pricingMode (مبل‌شویی): 'units' یا 'mattress_seat'. پیش‌فرض: خاموش (null).
      // seatFactors فقط برای 'mattress_seat' لازم است؛ ضریب بر حسب basis point (۱۰۰۰۰ = ۱٫۰).
      if (service.pricingMode != null && !PRICING_MODES.has(service.pricingMode)) {
        fail('TARIFF_INVALID', 'حالت قیمت‌گذاری خدمت معتبر نیست.');
      }
      if (service.pricingMode === 'mattress_seat') {
        const factors = service.seatFactors;
        if (!factors || typeof factors !== 'object' || Array.isArray(factors)) {
          fail('TARIFF_INVALID', 'ضرایب نشیمن برای این حالت لازم است.');
        }
        for (const key of ['7', '9']) {
          if (!Object.hasOwn(factors, key))
            fail('TARIFF_INVALID', 'ضریب نشیمن ۷ یا ۹ نفره کامل نیست.');
          assertSafeInteger(factors[key], 'TARIFF_INVALID', 'ضریب نشیمن باید عدد صحیح باشد.');
          if (factors[key] <= 0) fail('TARIFF_INVALID', 'ضریب نشیمن باید مثبت باشد.');
        }
      } else if (service.seatFactors != null) {
        fail('TARIFF_INVALID', 'ضرایب نشیمن فقط برای حالت مبل‌شویی مجاز است.');
      }
      if (
        service.staircaseKey != null &&
        (serviceId !== STAIR_SERVICE ||
          service.model !== 'fixed' ||
          typeof service.staircaseKey !== 'string' ||
          !/^[a-f0-9]{64}$/.test(service.staircaseKey))
      ) {
        fail('TARIFF_INVALID', 'شناسه تعرفه راه‌پله معتبر نیست.');
      }
      Object.defineProperty(services, serviceId, {
        value: {
          model: service.model,
          rate: service.rate,
          ...(service.staircaseKey ? { staircaseKey: service.staircaseKey } : {}),
          minQuantity: service.minQuantity == null ? null : service.minQuantity,
          ...(service.minCharge == null ? {} : { minCharge: service.minCharge }),
          ...(service.extraHourlyRate == null ? {} : { extraHourlyRate: service.extraHourlyRate }),
          maxQuantity: service.maxQuantity == null ? null : service.maxQuantity,
          exemptFromTierLock: service.exemptFromTierLock === true,
          pricingMode: service.pricingMode == null ? null : service.pricingMode,
          seatFactors:
            service.seatFactors == null
              ? null
              : { 7: service.seatFactors['7'], 9: service.seatFactors['9'] },
          ...copyAdjustments(service),
        },
        enumerable: true,
        writable: false,
        configurable: false,
      });
    }
    return { id: version.id, status: version.status, validFrom, validTo, services };
  });
  const published = versions.filter((version) => version.status === 'published');
  for (let i = 0; i < published.length; i += 1) {
    for (let j = i + 1; j < published.length; j += 1) {
      const leftEnd = published[i].validTo == null ? Infinity : published[i].validTo;
      const rightEnd = published[j].validTo == null ? Infinity : published[j].validTo;
      if (published[i].validFrom < rightEnd && published[j].validFrom < leftEnd) {
        fail('TARIFF_INVALID', 'نسخه‌های منتشرشده هم‌پوشانی دارند.');
      }
    }
  }
  return deepFreeze({
    companyId: raw.companyId,
    currencyUnit: raw.currencyUnit,
    versions,
  });
}

function selectVersion(policy, at) {
  const instant = at instanceof Date ? at.getTime() : parseInstant(at, 'INPUT_INVALID');
  if (!Number.isFinite(instant)) fail('INPUT_INVALID', 'زمان محاسبه معتبر نیست.');
  const matches = policy.versions.filter(
    (version) =>
      version.status === 'published' &&
      instant >= version.validFrom &&
      (version.validTo == null || instant < version.validTo),
  );
  if (matches.length === 0)
    fail('TARIFF_VERSION_NOT_FOUND', 'تعرفه معتبری برای این زمان وجود ندارد.');
  if (matches.length > 1)
    fail('TARIFF_VERSION_AMBIGUOUS', 'بیش از یک تعرفه منتشرشده برای این زمان معتبر است.');
  return matches[0];
}

function isOptionValue(value) {
  return (
    typeof value === 'boolean' ||
    Number.isSafeInteger(value) ||
    (typeof value === 'string' && value.trim() !== '' && value.length <= 80)
  );
}

// انتخاب‌هایی که صرفاً ترجیح سفارش‌اند و هرگز قیمت را تغییر نمی‌دهند؛ نبودن آن‌ها در تعرفه نباید رزرو را رد کند.
// `hours` is retained only for backward compatibility with older clients.
// The server-authoritative `quantity` remains the only billable duration.
const NON_PRICING_OPTION_IDS = new Set(['gender', 'seatSize', 'hours']);
const SEAT_SIZES = new Set(['7', '9']);
// خدمت‌هایی که حالت قیمت‌گذاری دارند؛ وقتی حالت خاموش (null) است، سرور قیمت نمی‌دهد.
const SERVICES_REQUIRING_PRICING_MODE = new Set(['sofa_carpet_washing']);

function allowedOptionIds(service) {
  const ids = new Set();
  for (const item of [...service.surcharges, ...service.factors, ...service.discounts]) {
    if (item.optionId) ids.add(item.optionId);
  }
  return ids;
}

function quote(policy, input) {
  if (!policy || typeof policy !== 'object' || !Object.isFrozen(policy)) {
    fail('TARIFF_INVALID', 'تعرفه باید از پیکربندی مورد اعتماد بارگذاری شده باشد.');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail('INPUT_INVALID', 'ورودی محاسبه معتبر نیست.');
  if (Object.prototype.hasOwnProperty.call(input, 'companyId')) {
    fail('INPUT_INVALID', 'شناسه شرکت ارسال‌شده توسط کلاینت پذیرفته نمی‌شود.');
  }
  if (
    Object.prototype.hasOwnProperty.call(input, 'price') ||
    Object.prototype.hasOwnProperty.call(input, 'claimedTotal')
  ) {
    fail('INPUT_INVALID', 'مبلغ ادعایی مشتری ورودی محاسبه نیست.');
  }
  const version = selectVersion(policy, input.at);
  if (typeof input.serviceId !== 'string' || input.serviceId.trim() === '')
    fail('INPUT_INVALID', 'خدمت مشخص نیست.');
  if (!Object.hasOwn(version.services, input.serviceId)) {
    fail('SERVICE_NOT_IN_TARIFF', 'این خدمت در تعرفه معتبر نیست.');
  }
  const service = version.services[input.serviceId];
  if (!service || typeof service !== 'object' || !MODELS.has(service.model)) {
    fail('SERVICE_NOT_IN_TARIFF', 'این خدمت در تعرفه معتبر نیست.');
  }
  if (SERVICES_REQUIRING_PRICING_MODE.has(input.serviceId) && service.pricingMode == null) {
    fail('SERVICE_UNAVAILABLE', 'این خدمت فعلاً در دسترس نیست.');
  }
  const options = input.options == null ? {} : input.options;
  if (!options || typeof options !== 'object' || Array.isArray(options))
    fail('INPUT_INVALID', 'گزینه‌ها معتبر نیستند.');
  const allowed = allowedOptionIds(service);
  let building;
  if (service.staircaseKey) {
    for (const key of [
      'floors',
      'unitsPerFloor',
      'parkingFloors',
      'noLift',
      'detergent',
      ...ADDONS,
    ])
      allowed.add(key);
    if (!input.staircaseRates) fail('TARIFF_INVALID', 'نرخ‌های راه‌پله در دسترس نیست.');
    building = calculateStaircase(input.staircaseRates, options);
    if (!building)
      fail('INPUT_INVALID', 'تعداد طبقات مسکونی، واحد در هر طبقه و طبقات پارکینگ را بررسی کنید.');
  }
  for (const [key, value] of Object.entries(options)) {
    if (!allowed.has(key) && !NON_PRICING_OPTION_IDS.has(key))
      fail('INPUT_INVALID', 'گزینه در تعرفه این خدمت نیست.');
    if (!isOptionValue(value)) fail('INPUT_INVALID', 'مقدار گزینه معتبر نیست.');
  }
  let quantity = 1;
  if (service.model === 'fixed') {
    if (input.quantity != null && input.quantity !== 1)
      fail('INPUT_INVALID', 'خدمت ثابت مقدار شمارشی نمی‌پذیرد.');
  } else {
    assertSafeInteger(input.quantity, 'INPUT_INVALID', 'مقدار محاسبه باید عدد صحیح باشد.');
    if (input.quantity < 1) fail('INPUT_INVALID', 'مقدار محاسبه باید مثبت باشد.');
    if (service.minQuantity != null && input.quantity < service.minQuantity)
      fail('INPUT_INVALID', 'مقدار از حداقل تعرفه کمتر است.');
    if (service.maxQuantity != null && input.quantity > service.maxQuantity)
      fail('INPUT_INVALID', 'مقدار از حداکثر تعرفه بیشتر است.');
    quantity = input.quantity;
  }
  let subtotal = mulDivHalfUp(building ? building.base : service.rate, quantity, 1);
  // مبل‌شویی حالت mattress_seat: نوع نشیمن (۷ یا ۹ نفره) از options.seatSize می‌آید و ضریب آن روی نرخ اعمال می‌شود.
  if (service.pricingMode === 'mattress_seat') {
    const seatSize = options.seatSize == null ? null : String(options.seatSize);
    if (!seatSize || !SEAT_SIZES.has(seatSize))
      fail('INPUT_INVALID', 'نوع نشیمن مبل (۷ یا ۹ نفره) لازم است.');
    subtotal = mulDivHalfUp(subtotal, service.seatFactors[seatSize], 10000);
  } else if (options.seatSize != null) {
    fail('INPUT_INVALID', 'نوع نشیمن فقط برای مبل‌شویی با این حالت مجاز است.');
  }
  if (service.minCharge != null) subtotal = Math.max(subtotal, service.minCharge);
  // D-82: ضریب سطح فقط روی نرخ پایه است. هزینهٔ جانبی ثابت بعداً بدون ضریب اضافه می‌شود.
  // تعدیل پیشنهاد متخصص (priceAdjustment) جداست و همچنان روی جمع پس از هزینه‌های جانبی می‌نشیند.
  if (
    Object.prototype.hasOwnProperty.call(input, 'baseRateBasisPoints') &&
    input.baseRateBasisPoints != null
  ) {
    assertSafeInteger(input.baseRateBasisPoints, 'INPUT_INVALID', 'ضریب سطح معتبر نیست.');
    if (input.baseRateBasisPoints < 1 || input.baseRateBasisPoints > 100000)
      fail('INPUT_INVALID', 'ضریب سطح معتبر نیست.');
    subtotal = mulDivHalfUp(subtotal, input.baseRateBasisPoints, 10000);
  }
  const breakdown = [{ kind: 'base', amount: subtotal }];
  if (building) {
    for (const line of building.lines) {
      subtotal += line.amount;
      if (!Number.isSafeInteger(subtotal)) fail('CALCULATION_INVALID', 'جمع هزینه نامعتبر است.');
      breakdown.push({ kind: 'surcharge', ...line });
    }
  }
  for (const factor of service.factors) {
    if (!Object.hasOwn(options, factor.optionId) || options[factor.optionId] !== factor.equals)
      continue;
    const next = mulDivHalfUp(subtotal, factor.basisPoints, 10000);
    breakdown.push({ kind: 'factor', id: factor.id, amount: next - subtotal });
    subtotal = next;
  }
  for (const surcharge of service.surcharges) {
    if (building && [...ADDONS, 'detergent'].includes(surcharge.optionId)) continue;
    if (!Object.hasOwn(options, surcharge.optionId) || options[surcharge.optionId] !== true)
      continue;
    if (!Number.isSafeInteger(subtotal + surcharge.amount))
      fail('CALCULATION_INVALID', 'جمع هزینه جانبی نامعتبر است.');
    breakdown.push({ kind: 'surcharge', id: surcharge.id, amount: surcharge.amount });
    subtotal += surcharge.amount;
  }
  // تعدیل قیمت پیشنهاد متخصص: درصدی از جمع پیش از تخفیف‌های تعرفه (بیش از ۱۰۰٪ هزینهٔ افزوده، کمتر از آن تخفیف).
  let discountTotal = 0;
  const adjustment = input.priceAdjustment;
  if (adjustment != null) {
    if (
      typeof adjustment !== 'object' ||
      Array.isArray(adjustment) ||
      typeof adjustment.id !== 'string' ||
      adjustment.id === ''
    ) {
      fail('INPUT_INVALID', 'تعدیل قیمت معتبر نیست.');
    }
    assertSafeInteger(
      adjustment.basisPoints,
      'INPUT_INVALID',
      'درصد تعدیل قیمت باید عدد صحیح باشد.',
    );
    if (adjustment.basisPoints < 1 || adjustment.basisPoints > 100000)
      fail('INPUT_INVALID', 'درصد تعدیل قیمت معتبر نیست.');
    const adjusted = mulDivHalfUp(subtotal, adjustment.basisPoints, 10000);
    if (adjusted < subtotal) {
      discountTotal += subtotal - adjusted;
      breakdown.push({ kind: 'discount', id: adjustment.id, amount: adjusted - subtotal });
    } else if (adjusted > subtotal) {
      breakdown.push({ kind: 'surcharge', id: adjustment.id, amount: adjusted - subtotal });
      subtotal = adjusted;
    }
  }
  for (const discount of service.discounts) {
    if (
      discount.optionId &&
      (!Object.hasOwn(options, discount.optionId) || options[discount.optionId] !== true)
    )
      continue;
    const amount = mulDivHalfUp(subtotal, discount.basisPoints, 10000);
    if (!Number.isSafeInteger(discountTotal + amount))
      fail('CALCULATION_INVALID', 'جمع تخفیف نامعتبر است.');
    discountTotal += amount;
    breakdown.push({ kind: 'discount', id: discount.id, amount: -amount });
  }
  // کد تخفیف مشتری (درصدی): بعد از تخفیف‌های تعرفه روی جمع باقی‌مانده اعمال می‌شود.
  if (input.promoDiscount != null) {
    const promo = input.promoDiscount;
    if (
      typeof promo !== 'object' ||
      Array.isArray(promo) ||
      typeof promo.id !== 'string' ||
      promo.id === ''
    ) {
      fail('INPUT_INVALID', 'کد تخفیف معتبر نیست.');
    }
    assertSafeInteger(promo.basisPoints, 'INPUT_INVALID', 'درصد کد تخفیف باید عدد صحیح باشد.');
    if (promo.basisPoints < 1 || promo.basisPoints > 10000)
      fail('INPUT_INVALID', 'درصد کد تخفیف معتبر نیست.');
    const remaining = subtotal - discountTotal;
    const amount = mulDivHalfUp(remaining, promo.basisPoints, 10000);
    discountTotal += amount;
    breakdown.push({ kind: 'discount', id: promo.id, amount: -amount });
  }
  if (discountTotal > subtotal) fail('CALCULATION_INVALID', 'تخفیف از مبلغ خدمت بیشتر است.');
  const baseHourlyRate = service.model === 'hourly' ? hourlyBaseRate(service) : 0;
  const extraHourlyRate = service.extraHourlyRate ?? baseHourlyRate + Math.ceil(baseHourlyRate / 4);
  return deepFreeze({
    ...(service.model === 'hourly' &&
    Number.isSafeInteger(extraHourlyRate) &&
    extraHourlyRate > baseHourlyRate
      ? { extraHourlyRate }
      : {}),
    companyId: policy.companyId,
    currencyUnit: policy.currencyUnit,
    tariffVersionId: version.id,
    serviceId: input.serviceId,
    model: service.model,
    subtotal,
    discountTotal,
    total: subtotal - discountTotal,
    breakdown,
  });
}

function loadDeploymentTariff(env = process.env) {
  const file = env && env.PAKSHO_TARIFF_FILE;
  if (typeof file !== 'string' || file.trim() === '') {
    fail('TARIFF_NOT_CONFIGURED', 'فایل تعرفه مورد اعتماد این استقرار تنظیم نشده است.');
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail('TARIFF_INVALID', 'فایل تعرفه مورد اعتماد خوانده یا تفسیر نشد.');
  }
  return validatePolicy(parsed);
}

module.exports = {
  TariffError,
  validatePolicy,
  selectVersion,
  quote,
  loadDeploymentTariff,
};
