const { orderPriceStatus, currentPricingRules, workerMinimumBaseAmount } = require('./pricing/priceStatus');
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  createWorkerDocumentStorage,
  rememberDocument,
  assignDocument,
} = require('./workerDocumentStorage');
const { createDataStore, normalizeIsoTimestamp } = require('./dataStore');
const { normalizeOrderLocation, sameOrderLocation, bookingMapConfig, readLocalBookingMapTile } = require('./orderLocation');
const { reverseBookingAddress } = require('./bookingAddress');
const { registerCommissionRoutes } = require('./commissionRoutes');
const { registerCompletionRoutes } = require('./completionRoutes');
const customerRequestDurationPolicy = require('./customerRequestDurationPolicy.json');
const customerAvatarPolicy = require('./customerAvatarPolicy.json');
const { registerCustomerTrialPayments } = require('./customerTrialPayments');
const { registerWorkerWalletRoutes } = require('./workerWalletRoutes');
const { registerPaymentSettingsRoutes } = require('./paymentSettingsRoutes');
const { registerServiceAreaRoutes } = require('./serviceAreaRoutes');
const { registerWorkerServiceAreaRoutes } = require('./workerServiceAreaRoutes');
const { registerWorkerBankRoutes } = require('./workerBankRoutes');
const kavenegarSms = require('./kavenegarSms');
const { assertKeyConfigured, secretsMatch } = require('./fieldCrypto');
const { resolvePricingMode } = require('./pricing/pricingMode');
const {
  issueOrderQuote,
  confirmOrderQuote,
  matchExistingServerOrder,
  mapPricingError,
  serverRequestConflicts,
  setOfferResolver,
  setTierResolver,
  setDirectRequestResolver,
  setPromoResolver,
  previewOfferPrice,
  QuoteError,
  withCustomerRequestAcceptance,
  isAcceptingCustomerRequest,
  quantityForWindow,
} = require('./pricing/orderQuote');
const { tehranWallParts } = require('./jalaliMonth');
const { orderScheduleDate } = require('./orderScheduleDate');
const { gregorianToJalali } = require('./jalaliMonth');
const { OfferError, validateOfferInput } = require('./workerOffers');
const { workerMeetsRequestedTier } = require('./tierPricingPolicy');
const { buildOfferReport } = require('./offerReport');
const { registerDraft, publishVersion, readAdminTariff, establishInitialTariff, initialTariffSetup } = require('./pricing/tariffPublication');
const { readSourceIdentity, sourceIdentityScriptJson } = require('../tools/sourceIdentity.cjs');
const SOURCE_IDENTITY = readSourceIdentity();

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(path.join(__dirname, '.env'));
loadEnvFile(path.join(__dirname, '..', '.env'));
assertKeyConfigured();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
let adminPassword =
  typeof process.env.PAKSHO_ADMIN_PASSWORD === 'string' && process.env.PAKSHO_ADMIN_PASSWORD.trim()
    ? process.env.PAKSHO_ADMIN_PASSWORD.trim()
    : '';
const USER_SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const CLIENT_REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const ADMIN_ORDER_STATUSES = ['PENDING', 'ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const ADMIN_USER_STATUSES = ['REGISTERED', 'PENDING_VERIFICATION', 'APPROVED', 'ACTIVE', 'REJECTED', 'BLOCKED'];
const ENFORCE_WORKER_COMPLIANCE = process.env.NODE_ENV !== 'test' || process.env.PAKSHO_TEST_WORKER_COMPLIANCE === '1';
// برچسب فارسی وضعیت کاربر برای پیام‌ها؛ وضعیت خام انگلیسی به کاربر نشان داده نمی‌شود (D-06).
const USER_STATUS_LABELS = {
  REGISTERED: 'ثبت‌نام اولیه',
  PENDING_VERIFICATION: 'در انتظار بررسی مدارک',
  APPROVED: 'تأیید شده',
  ACTIVE: 'فعال',
  REJECTED: 'رد شده',
  BLOCKED: 'مسدود شده',
};
const MIN_ORDER_PRICE = 50000;
const MAX_ORDER_PRICE = 20000000;
const MAX_DOC_CHARS = 400000;
const MAX_ID_DOC_BYTES = 8 * 1024 * 1024;
const workerIdentity = require('./workerIdentityDocuments');
const workerDocuments = createWorkerDocumentStorage(
  process.env.PAKSHO_WORKER_DOC_DIR
    ? path.resolve(process.env.PAKSHO_WORKER_DOC_DIR)
    : path.join(__dirname, 'uploads', 'worker-docs')
);
const workerGuaranteeDocuments = createWorkerDocumentStorage(
  process.env.PAKSHO_WORKER_GUARANTEE_DOC_DIR
    ? path.resolve(process.env.PAKSHO_WORKER_GUARANTEE_DOC_DIR)
    : path.join(__dirname, 'uploads', 'worker-guarantees')
);

const { corsOptionsFromEnv } = require('./corsConfig');
app.use(cors(corsOptionsFromEnv(process.env)));
// Only onboarding receives up to three 8 MiB images as base64. Other JSON limits are unchanged.
app.put('/api/users/worker-onboarding', express.json({ limit: '34mb' }));
app.use(express.json({ limit: '12mb' }));
app.use('/uploads', (req, res) => {
  res.status(404).json({ success: false, message: 'یافت نشد.' });
});
app.use('/data', (req, res) => {
  res.status(404).json({ success: false, message: 'یافت نشد.' });
});

const store = createDataStore(
  process.env.PAKSHO_SQLITE_PATH
    ? path.resolve(process.env.PAKSHO_SQLITE_PATH)
    : path.join(__dirname, 'data', 'paksho.sqlite')
);
const otpSendWindow = new Map();
const adminLoginAttempts = new Map();
const otpReviewCodes = new Map();

function pruneExpiredSessions() {
  store.pruneSessions(Date.now());
}

function bearerToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function clientKey(req) {
  return String(req.ip || req.socket.remoteAddress || 'unknown');
}

function issueUserSession(user) {
  pruneExpiredSessions();
  const token = crypto.randomBytes(24).toString('hex');
  store.createSession(token, {
    userId: user.id,
    role: user.role,
    expires: Date.now() + USER_SESSION_MS
  });
  return token;
}

function revokeUserSession(token) {
  if (!token) return false;
  return store.deleteSession(token);
}

function authUserFromRequest(req) {
  const token = bearerToken(req);
  if (!token) return null;
  const session = store.getSession(token);
  if (!session) return null;
  if (session.expires < Date.now()) {
    store.deleteSession(token);
    return null;
  }
  const user = store.getUser(session.userId);
  if (!user || user.role !== session.role) return null;
  return user;
}

function requireUser(req, res) {
  const user = authUserFromRequest(req);
  if (!user) {
    res.status(401).json({ success: false, message: 'ورود لازم است.' });
    return null;
  }
  if (user.status === 'BLOCKED') {
    res.status(403).json({ success: false, code: 'ACCOUNT_BLOCKED', message: 'حساب شما مسدود شده است.' });
    return null;
  }
  return user;
}

function detectImageKind(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function parseIdDocFile(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'مدرک هویتی الزامی است.' };
  }
  const mime = typeof payload.mimeType === 'string' ? payload.mimeType.trim().toLowerCase() : '';
  const allowed = { 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
  if (!allowed[mime]) {
    return { error: 'فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.' };
  }
  const raw = typeof payload.data === 'string' ? payload.data.trim() : '';
  if (!raw) return { error: 'مدرک هویتی الزامی است.' };
  const cleaned = raw.replace(/^data:[^;]+;base64,/i, '').replace(/\s/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned) || cleaned.length % 4 !== 0) {
    return { error: 'فایل مدرک معتبر نیست.' };
  }
  const buffer = Buffer.from(cleaned, 'base64');
  if (!buffer.length || buffer.length > MAX_ID_DOC_BYTES) {
    return { error: 'حجم این تصویر بیشتر از ۸ مگابایت است. لطفاً فایل کوچک‌تری انتخاب کنید.' };
  }
  const kind = detectImageKind(buffer);
  if (!kind || kind !== allowed[mime]) {
    return { error: 'محتوای فایل با نوع تصویر اعلام‌شده یکی نیست.' };
  }
  return { buffer, ext: kind === 'jpeg' ? 'jpg' : kind };
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    phone: user.phone,
    role: user.role,
    status: user.status,
    isProfileComplete: !!user.isProfileComplete,
    name: user.name || '',
    birthDate: user.birthDate || '',
    avatar: user.avatar || '',
    address: user.address || '',
    city: user.city || '',
    skills: Array.isArray(user.skills) ? user.skills : [],
    addresses: Array.isArray(user.addresses) ? user.addresses : [],
    savedAddresses: Array.isArray(user.savedAddresses) ? user.savedAddresses : [],
    createdAt: user.createdAt
  };
}

function otpUserView(user) {
  const view = publicUser(user);
  // Temporary opt-in mitigation for incomplete large login responses. Never change stored profile data.
  if (!view || process.env.PAKSHO_COMPACT_OTP_RESPONSE !== '1' ||
      typeof view.avatar !== 'string' || Buffer.byteLength(view.avatar, 'utf8') <= 8 * 1024) {
    return view;
  }
  return { ...view, avatar: '', avatarDeferred: true };
}

function adminUserView(user) {
  const base = publicUser(user);
  if (!base) return null;
  return {
    ...base,
    nationalIdMasked: user.nationalId
      ? String(user.nationalId).slice(0, 3) + '****' + String(user.nationalId).slice(-3)
      : '',
    bankShebaMasked: user.bankSheba
      ? String(user.bankSheba).slice(0, 4) + '****' + String(user.bankSheba).slice(-4)
      : '',
    hasNationalId: !!user.nationalId,
    hasBankSheba: !!user.bankSheba,
    hasIdDoc: !!user.idDoc,
    ...(user.role === 'WORKER' ? {
      identityDocuments: workerIdentity.summarizeDocuments(user.workerIdentityDocuments),
      workerCompliance: (() => { const state = store.workerCompliance.workerView(user.id); return {
        agreementAvailable: state.agreementAvailable, agreementAccepted: state.agreementAccepted,
        agreementVersion: state.agreement?.version || null, agreementAcceptedAt: state.agreement?.acceptedAt || null,
        guaranteeStatus: state.guarantee?.status || null, guaranteeApproved: state.guaranteeApproved,
        guaranteeMethod: state.guarantee?.method || null, guaranteeReceiptNumber: state.guarantee?.receiptNumber || null,
        eligible: state.eligible,
      }; })(),
    } : {}),
  };
}

function createOrderId() {
  let id = '';
  do {
    id = 'ORD-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(4).toString('hex');
  } while (store.getOrder(id));
  return id;
}

function sanitizePricing(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numericKeys = [
    'subtotal',
    'earlyBirdDiscountRate',
    'earlyBirdDiscountAmount',
    'tierDiscountRate',
    'tierDiscountAmount',
    'recurringDiscountRate',
    'recurringDiscountAmount',
    'discountRate',
    'discountAmount',
    'total',
  ];
  const pricing = {};
  for (const key of numericKeys) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key])) pricing[key] = value[key];
  }
  if (typeof value.recurringDiscountDeferred === 'boolean') {
    pricing.recurringDiscountDeferred = value.recurringDiscountDeferred;
  }
  return typeof pricing.total === 'number' ? pricing : null;
}

function sanitizeServiceOptions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const options = {};
  for (const [key, raw] of Object.entries(value).slice(0, 20)) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) continue;
    if (typeof raw === 'string') {
      const text = raw.trim().slice(0, 80);
      if (text) options[key] = text;
    } else if (typeof raw === 'number' && Number.isFinite(raw)) {
      options[key] = raw;
    } else if (typeof raw === 'boolean') {
      options[key] = raw;
    }
  }
  return Object.keys(options).length ? options : null;
}

function parseOrderPrice(raw) {
  const price = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(price) || !Number.isInteger(price)) return null;
  if (price < MIN_ORDER_PRICE || price > MAX_ORDER_PRICE) return null;
  return price;
}

function generateOtpCode() {
  return String(crypto.randomInt(1000, 10000));
}

function rememberReviewCode(phone, code, expires) {
  const now = Date.now();
  for (const [key, row] of otpReviewCodes) {
    if (row.expires <= now) otpReviewCodes.delete(key);
  }
  otpReviewCodes.set(phone, { code: String(code), expires });
}

function listReviewCodes() {
  const now = Date.now();
  const items = [];
  for (const [phone, row] of otpReviewCodes) {
    if (row.expires <= now || !kavenegarSms.isOtpReviewPhone(phone)) {
      otpReviewCodes.delete(phone);
      continue;
    }
    items.push({ phone, code: row.code, expires: row.expires });
  }
  return items;
}

function checkAdminLoginRate(key) {
  const now = Date.now();
  const entry = adminLoginAttempts.get(key) || { fails: 0, lockedUntil: 0 };
  if (entry.lockedUntil > now) {
    return { ok: false, waitSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  return { ok: true, entry };
}

function recordAdminLoginFailure(key, entry) {
  entry.fails += 1;
  if (entry.fails >= 5) {
    // Slow automated guessing without making a legitimate typo a 15-minute dead end.
    entry.lockedUntil = Date.now() + 5 * 60 * 1000;
    entry.fails = 0;
  }
  adminLoginAttempts.set(key, entry);
}

function sameSecret(left, right) {
  const a = crypto.createHash('sha256').update(String(left)).digest();
  const b = crypto.createHash('sha256').update(String(right)).digest();
  return crypto.timingSafeEqual(a, b);
}

function adminPasswordFile() {
  const raw = process.env.PAKSHO_ADMIN_PASSWORD_FILE;
  if (typeof raw === 'string' && raw.trim()) return path.resolve(raw.trim());
  return path.join(__dirname, '.env');
}

function writeAdminPassword(next) {
  const file = adminPasswordFile();
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const lines = text.split(/\r?\n/);
  let found = false;
  const out = lines.map((line) => {
    if (line.startsWith('PAKSHO_ADMIN_PASSWORD=')) {
      found = true;
      return 'PAKSHO_ADMIN_PASSWORD=' + next;
    }
    return line;
  });
  if (!found) out.push('PAKSHO_ADMIN_PASSWORD=' + next);
  const body = out.join('\n').replace(/\n*$/, '\n');
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, body, { mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* ویندوز این حالت را ندارد */ }
  adminPassword = next;
  process.env.PAKSHO_ADMIN_PASSWORD = next;
}

if (!adminPassword) {
  console.warn(
    '[Paksho] PAKSHO_ADMIN_PASSWORD تنظیم نشده؛ ورود مدیر غیرفعال است. مقدار را در server/.env قرار دهید.'
  );
} else if (IS_PRODUCTION) {
  console.log('[Paksho] رمز مدیر از محیط خوانده شد.');
}

// ------------------- API عمومی و احراز هویت -------------------

// 1. ارسال OTP
app.post('/api/auth/send-otp', async (req, res) => {
  const phone = kavenegarSms.normalizeIranMobile(req.body?.phone);
  if (!phone) {
    return res.status(400).json({ success: false, message: 'شماره همراه باید با ۰۹ و ۱۱ رقم باشد.' });
  }

  const now = Date.now();
  const windowKey = phone;
  const window = otpSendWindow.get(windowKey) || { count: 0, startedAt: now };
  if (now - window.startedAt > 60 * 60 * 1000) {
    window.count = 0;
    window.startedAt = now;
  }
  if (window.count >= 8) {
    return res.status(429).json({
      success: false,
      message: 'تعداد درخواست کد برای این شماره بیش از حد مجاز است. یک ساعت دیگر تلاش کنید.'
    });
  }

  const existingOtp = store.getOtp(phone);
  if (existingOtp && now - existingOtp.lastSent < OTP_RESEND_MS) {
    const waitSec = Math.ceil((OTP_RESEND_MS - (now - existingOtp.lastSent)) / 1000);
    return res.status(429).json({
      success: false,
      message: `لطفاً ${waitSec} ثانیه دیگر جهت درخواست مجدد کد شکیبایی ورزید.`
    });
  }

  const devCode = kavenegarSms.devFixedOtp();
  const code = devCode || generateOtpCode();
  const reviewPhone = !devCode && kavenegarSms.isOtpReviewPhone(phone);
  let delivery;
  if (devCode || kavenegarSms.useFakeSms() || reviewPhone) {
    delivery = { ok: true };
  } else {
    delivery = await kavenegarSms.sendOtp(phone, code);
  }
  if (!delivery.ok) {
    const message = delivery.status === 424
      ? 'قالب پیامک تایید آماده نیست. کد تایید صادر نشد.'
      : 'ارسال پیامک انجام نشد. کد تایید صادر نشد.';
    return res.status(503).json({ success: false, message });
  }

  store.saveOtp(phone, {
    code,
    attempts: 0,
    lastSent: now,
    expires: now + OTP_TTL_MS
  });
  if (kavenegarSms.useFakeSms()) {
    try {
      kavenegarSms.writeFakeSmsOutbox(phone, code);
    } catch {
      console.error('[Paksho] صندوق پیامک آزمایشی نوشته نشد.');
    }
  }
  if (reviewPhone) rememberReviewCode(phone, code, now + OTP_TTL_MS);
  window.count += 1;
  otpSendWindow.set(windowKey, window);

  if (devCode) {
    return res.json({ success: true, message: 'حالت توسعه: پیامک ارسال نشد. کد ۱۲۳۴ را وارد کنید.' });
  }
  if (reviewPhone) {
    return res.json({ success: true, message: 'کد ورود برای بررسی مدیر ثبت شد.' });
  }
  res.json({
    success: true,
    message: 'کد تایید پیامک شد.'
  });
});

// 2. بررسی OTP
app.post('/api/auth/verify-otp', (req, res) => {
  const phone = kavenegarSms.normalizeIranMobile(req.body?.phone);
  const code = typeof req.body?.code === 'string'
    ? req.body.code.trim()
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    : '';
  const role = req.body?.role;

  // Only a human-entered four-digit OTP is a valid credential; stored HMACs are never input codes.
  if (!phone || !/^\d{4}$/.test(code)) {
    return res.status(400).json({ success: false, message: 'شماره تلفن و کد تایید الزامی است.' });
  }

  const otpData = store.getOtp(phone);
  if (!otpData) {
    return res.status(400).json({ success: false, message: 'درخواستی برای این شماره یافت نشد.' });
  }

  if (otpData.expires && Date.now() > otpData.expires) {
    store.deleteOtp(phone);
    return res.status(400).json({ success: false, message: 'کد تایید منقضی شده است. دوباره درخواست دهید.' });
  }

  if (otpData.attempts >= OTP_MAX_ATTEMPTS) {
    return res.status(429).json({ success: false, message: 'تعداد تلاش‌های ناموفق بیش از حد مجاز است.' });
  }

  if (!secretsMatch(code, otpData.code)) {
    store.saveOtp(phone, { ...otpData, attempts: otpData.attempts + 1 });
    return res.status(400).json({ success: false, message: 'کد تایید اشتباه است.' });
  }

  const requestedRole = role === 'WORKER' ? 'WORKER' : 'CUSTOMER';
  let user = store.transaction(() => {
    store.deleteOtp(phone);
    let nextUser = store.getUserByPhone(phone, requestedRole);
    if (!nextUser) {
      const cityCatalog = store.serviceAreas.read();
      nextUser = store.createUser({
        id: 'USER-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
        phone,
        role: requestedRole,
        status: requestedRole === 'WORKER' ? 'REGISTERED' : 'ACTIVE',
        isProfileComplete: false,
        name: '',
        nationalId: '',
        birthDate: '',
        avatar: '',
        idDoc: '',
        address: '',
        city: cityCatalog.cities.find(city => city.id === cityCatalog.defaultCityId).name,
        skills: [],
        bankSheba: '',
        addresses: [],
        savedAddresses: [],
        createdAt: new Date().toISOString()
      });
    }
    return nextUser;
  });

  res.json({
    success: true,
    user: otpUserView(user),
    token: issueUserSession(user)
  });
});

app.post('/api/auth/logout', (req, res) => {
  const token = bearerToken(req);
  revokeUserSession(token);
  res.json({ success: true });
});

app.get('/api/qa/connection-receipt', require('./isolatedConnectionReceipt').createIsolatedConnectionReceipt({
  env: process.env, requireUser, commit: SOURCE_IDENTITY.commit,
}));

app.get('/api/users/me', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  res.json({ success: true, user: publicUser(authUser) });
});

// درجهٔ داخلی خود متخصص (D-67، D-71). فقط برای خود او؛ آستانه، امتیاز و موجودی فرستاده نمی‌شود.
// خواندن ردیفی نمی‌سازد و نبودن ردیف یعنی خاکستری (D-40).
app.get('/api/workers/me/tier', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'WORKER') {
    return res.status(403).json({ success: false, message: 'درجه فقط برای متخصص است.' });
  }
  const account = store.getUserPoints(authUser.id);
  const progress = store.workerTierProgress(authUser.id);
  res.json({
    success: true,
    tierKey: account && account.tierKey ? account.tierKey : 'gray',
    tierSince: account && account.tierSince ? account.tierSince : null,
    // D-75: درجهٔ بعد و مقدار باقی‌مانده؛ قانون نامعتبر یعنی null.
    next: progress ? progress.next : null,
  });
});

// میانگین ستارهٔ خود متخصص (D-73). فقط برای خود او؛ نظر و برچسب مشتری فرستاده نمی‌شود (D-32).
app.get('/api/workers/me/rating', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'WORKER') {
    return res.status(403).json({ success: false, message: 'میانگین ستاره فقط برای متخصص است.' });
  }
  const stats = store.workerRatingStats(authUser.id);
  res.json({ success: true, average: stats.average, count: stats.count });
});

// D-63: residence only; independent of onboarding and its verification transitions.
app.route('/api/workers/me/address')
  .all((req, res, next) => {
    const authUser = requireUser(req, res);
    if (!authUser) return;
    if (authUser.role !== 'WORKER') {
      return res.status(403).json({ success: false, message: 'این بخش فقط برای متخصص است.' });
    }
    if (Object.keys(req.query).length) {
      return res.status(400).json({ success: false, message: 'پارامتر اضافی مجاز نیست.' });
    }
    res.set('Cache-Control', 'no-store');
    res.locals.workerAddressUser = authUser;
    next();
  })
  .get((req, res) => {
    res.json({ success: true, address: res.locals.workerAddressUser.address });
  })
  .put((req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).length !== 1 || !Object.hasOwn(body, 'address')) {
      return res.status(400).json({ success: false, message: 'فقط فیلد آدرس مجاز است.' });
    }
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    if (!address || address.length > 300 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(address)) {
      return res.status(400).json({ success: false, message: 'آدرس باید متن معتبر بین ۱ تا ۳۰۰ نویسه باشد.' });
    }
    try {
      const saved = store.updateWorkerAddress(res.locals.workerAddressUser.id, address);
      res.json({ success: true, address: saved });
    } catch {
      res.status(500).json({ success: false, message: 'ذخیره آدرس انجام نشد. دوباره تلاش کنید.' });
    }
  });

function normalizeWorkerSkills(skills) {
  if (!Array.isArray(skills)) return null;
  const out = [];
  const seen = new Set();
  for (const raw of skills) {
    if (typeof raw !== 'string') return null;
    const id = raw.trim();
    if (!id || id.length > 40) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length > 20) return null;
  }
  return out;
}

// مهارت‌های ثبت‌شده متخصص؛ فقط skillsJson عوض می‌شود و مسیر ثبت‌نام صدا زده نمی‌شود.
app.route('/api/workers/me/skills')
  .all((req, res, next) => {
    const authUser = requireUser(req, res);
    if (!authUser) return;
    if (authUser.role !== 'WORKER') {
      return res.status(403).json({ success: false, message: 'این بخش فقط برای متخصص است.' });
    }
    if (Object.keys(req.query).length) {
      return res.status(400).json({ success: false, message: 'پارامتر اضافی مجاز نیست.' });
    }
    res.set('Cache-Control', 'no-store');
    res.locals.workerSkillsUser = authUser;
    next();
  })
  .get((req, res) => {
    const skills = Array.isArray(res.locals.workerSkillsUser.skills) ? res.locals.workerSkillsUser.skills : [];
    res.json({ success: true, skills });
  })
  .put((req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).length !== 1 || !Object.hasOwn(body, 'skills')) {
      return res.status(400).json({ success: false, message: 'فقط فیلد خدمات مجاز است.' });
    }
    const skills = normalizeWorkerSkills(body.skills);
    if (!skills) {
      return res.status(400).json({ success: false, message: 'فهرست خدمات معتبر نیست.' });
    }
    try {
      const saved = store.updateWorkerSkills(res.locals.workerSkillsUser.id, skills);
      res.json({ success: true, skills: saved });
    } catch {
      res.status(500).json({ success: false, message: 'ذخیره خدمات انجام نشد. دوباره تلاش کنید.' });
    }
  });

// 3. پروفایل مشتری
app.put('/api/users/customer-profile', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری می‌تواند این پروفایل را تغییر دهد.' });
  }
  const { userId, name, nationalId, birthDate, address } = req.body || {};
  if (userId && userId !== authUser.id) {
    return res.status(403).json({ success: false, message: 'تغییر پروفایل کاربر دیگر مجاز نیست.' });
  }
  const nextName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
  const nextNationalId = typeof nationalId === 'string' ? nationalId.trim() : '';
  const nextBirthDate = typeof birthDate === 'string' ? birthDate.trim().slice(0, 20) : '';
  const nextAddress = typeof address === 'string' ? address.trim().slice(0, 300) : '';

  if (nextNationalId && !/^\d{10}$/.test(nextNationalId)) {
    return res.status(400).json({ success: false, message: 'کد ملی باید ۱۰ رقم باشد.' });
  }

  const user = store.transaction(() => {
    const current = store.getUser(authUser.id);
    if (nextName) current.name = nextName;
    if (nextNationalId) current.nationalId = nextNationalId;
    if (nextBirthDate) current.birthDate = nextBirthDate;
    if (nextAddress) {
      current.address = nextAddress;
      if (!current.addresses) current.addresses = [];
      if (!current.addresses.includes(nextAddress)) current.addresses.push(nextAddress);
      // اولین آدرس فرم هویت باید در فهرست آدرس‌های ساختاریِ رزرو هم دیده شود.
      if (!Array.isArray(current.savedAddresses) || current.savedAddresses.length === 0) {
        current.savedAddresses = [sanitizeSavedAddress({
          id: 'addr-' + crypto.randomBytes(6).toString('hex'),
          title: 'آدرس اصلی',
          fullAddress: nextAddress,
          recipientName: current.name || '',
          contactPhone: current.phone || '',
          isDefault: true,
        })].filter(Boolean);
      }
    }
    current.isProfileComplete = !!(current.name && current.nationalId);
    return store.updateUser(current);
  });

  res.json({ success: true, user: publicUser(user) });
});

// 3b. عکس پروفایل (مشترک بین مشتری و متخصص)
app.put('/api/users/avatar', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  const { avatar } = req.body || {};
  const nextAvatar = typeof avatar === 'string' ? avatar.trim() : '';
  if (!nextAvatar) {
    return res.status(400).json({ success: false, message: 'تصویر پروفایل الزامی است.' });
  }
  if (nextAvatar.length > customerAvatarPolicy.maxDataUriChars) {
    return res.status(400).json({ success: false, message: 'حجم عکس پروفایل پس از آماده‌سازی باید حداکثر حدود ۳۰۰ کیلوبایت باشد.' });
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(nextAvatar)) {
    return res.status(400).json({ success: false, message: 'فرمت تصویر پروفایل مجاز نیست.' });
  }
  const user = store.transaction(() => {
    const current = store.getUser(authUser.id);
    current.avatar = nextAvatar;
    return store.updateUser(current);
  });
  res.json({ success: true, user: publicUser(user) });
});

// 4. آنبوردینگ متخصص
function sanitizeSavedAddress(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const title = text(raw.title, 80);
  const fullAddress = text(raw.fullAddress, 300);
  if (!title || !fullAddress) return null;
  return {
    id: text(raw.id, 80) || ('addr-' + crypto.randomBytes(6).toString('hex')),
    title,
    district: text(raw.district, 80),
    ...(typeof raw.city === 'string' && raw.city.trim() ? { city: text(raw.city, 80) } : {}),
    ...(typeof raw.cityId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.cityId) ? { cityId: raw.cityId } : {}),
    fullAddress,
    plaque: text(raw.plaque, 20),
    unit: text(raw.unit, 20),
    recipientName: text(raw.recipientName, 80),
    contactPhone: text(raw.contactPhone, 20),
    isDefault: raw.isDefault === true
  };
}

app.get('/api/users/addresses', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری به آدرس‌های خودش دسترسی دارد.' });
  }
  res.json({ success: true, addresses: store.getAddresses(authUser.id) });
});

app.put('/api/users/addresses', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری می‌تواند آدرس خودش را ذخیره کند.' });
  }
  const incoming = Array.isArray(req.body && req.body.addresses) ? req.body.addresses : null;
  if (!incoming) {
    return res.status(400).json({ success: false, message: 'فهرست آدرس معتبر نیست.' });
  }
  const addresses = incoming.slice(0, 20).map(sanitizeSavedAddress).filter(Boolean);
  let defaultSeen = false;
  addresses.forEach((address) => {
    if (address.isDefault && !defaultSeen) {
      defaultSeen = true;
      return;
    }
    address.isDefault = false;
  });
  const savedAddresses = store.updateAddresses(authUser.id, addresses);
  res.json({ success: true, addresses: savedAddresses });
});

const WORKER_GENDERS = ['FEMALE', 'MALE'];
app.put('/api/users/worker-onboarding', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'WORKER') {
    return res.status(403).json({ success: false, message: 'فقط متخصص می‌تواند مدارک خودش را ثبت کند.' });
  }
  const { userId, name, nationalId, birthDate, avatar, idDocFile, identityDocuments, address, city, skills, bankSheba, gender } = req.body || {};
  if (userId && userId !== authUser.id) {
    return res.status(403).json({ success: false, message: 'تغییر مدارک متخصص دیگر مجاز نیست.' });
  }
  const user = authUser;
  const nextName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
  const nextNationalId = typeof nationalId === 'string' ? nationalId.trim() : '';
  const nextBirthDate = typeof birthDate === 'string'
    ? birthDate.trim().slice(0, 20)
    : (typeof user.birthDate === 'string' ? user.birthDate : '');
  const bankShebaProvided = typeof bankSheba === 'string';
  const nextBankSheba = bankShebaProvided ? bankSheba.trim().toUpperCase() : (user.bankSheba || '');
  // D-64: registration must not bypass the independent PIN-protected edit path.
  if ((user.bankSheba || store.workerBank.read(user.id).bankDetails?.hasPin) && bankShebaProvided && nextBankSheba !== user.bankSheba) {
    return res.status(409).json({ success: false, code: 'BANK_EDIT_REQUIRES_PIN', message: 'برای تغییر شبا از بخش مستقل حساب متخصص و رمز شبا استفاده کنید.' });
  }
  const nextAvatar = typeof avatar === 'string' ? avatar.trim() : '';
  // جنسیت متخصص: اختیاری؛ فقط مقدار شناخته‌شده پذیرفته می‌شود تا فیلتر درخواست‌ها روی داده‌ی معتبر کار کند.
  const nextGender = typeof gender === 'string' ? gender.trim().toUpperCase() : '';
  if (nextGender && !WORKER_GENDERS.includes(nextGender)) {
    return res.status(400).json({ success: false, message: 'جنسیت متخصص باید مرد یا زن باشد.' });
  }
  // Legacy clients may submit a single document for pending review only.
  // Never treat that untyped document as the three required documents.
  const typedSubmission = identityDocuments !== undefined;
  if (!typedSubmission && Object.keys(user.workerIdentityDocuments || {}).length) {
    return res.status(400).json({ success: false, message: 'برای تکمیل مدارک از نسخه جدید اپ متخصص استفاده کنید.' });
  }
  const parsedDocuments = typedSubmission ? workerIdentity.parseDocumentUpdates(identityDocuments, parseIdDocFile) : null;
  const uploadedIdDoc = typedSubmission ? null : parseIdDocFile(idDocFile);

  if (!nextName) {
    return res.status(400).json({ success: false, message: 'نام متخصص الزامی است.' });
  }
  if (!/^\d{10}$/.test(nextNationalId)) {
    return res.status(400).json({ success: false, message: 'کد ملی باید ۱۰ رقم باشد.' });
  }
  if (bankShebaProvided && nextBankSheba && !/^IR\d{24}$/.test(nextBankSheba)) {
    return res.status(400).json({ success: false, message: 'شماره شبا باید با IR و ۲۴ رقم باشد.' });
  }
  if (nextAvatar && nextAvatar.length > MAX_DOC_CHARS) {
    return res.status(400).json({ success: false, message: 'حجم تصویر پروفایل بیش از حد مجاز است.' });
  }
  const documentError = typedSubmission ? parsedDocuments.error : uploadedIdDoc.error;
  if (documentError) {
    return res.status(400).json({ success: false, message: documentError });
  }

  const replacementKinds = workerIdentity.requiredReplacementKinds(user, {
    name: nextName,
    nationalId: nextNationalId,
    birthDate: nextBirthDate,
  });
  const missingReplacementKinds = replacementKinds.filter(kind =>
    !typedSubmission || !parsedDocuments.files[kind]
  );
  if (missingReplacementKinds.length) {
    const labels = missingReplacementKinds.map(kind => workerIdentity.LABELS[kind]).join('، ');
    return res.status(400).json({
      success: false,
      code: 'IDENTITY_DOCUMENT_REPLACEMENT_REQUIRED',
      message: 'برای تغییر اطلاعات هویتی، بارگذاری مدرک جدید الزامی است: ' + labels + '.',
    });
  }
  if (nextAvatar && nextAvatar.startsWith('data:') && !/^data:image\/(png|jpeg|jpg|webp);/i.test(nextAvatar)) {
    return res.status(400).json({ success: false, message: 'فرمت تصویر پروفایل مجاز نیست.' });
  }

  const previousDocument = rememberDocument(user);
  const previousIdentityDocuments = workerIdentity.normalizedDocuments(user.workerIdentityDocuments);
  if (typedSubmission) {
    const missingKinds = workerIdentity.KINDS.filter(kind => !previousIdentityDocuments[kind] && !parsedDocuments.files[kind]);
    if (missingKinds.length) {
      const missingLabels = missingKinds.map(kind => workerIdentity.LABELS[kind]).join('، ');
      return res.status(400).json({
        success: false,
        message: 'مدارک زیر برای تکمیل احراز هویت لازم است: ' + missingLabels + '.',
      });
    }
  }


  let storedDocument = null;
  let storedIdentityDocuments = {};
  let nextIdentityDocuments = typedSubmission ? previousIdentityDocuments : {};
  try {
    if (typedSubmission) {
      storedIdentityDocuments = workerIdentity.uploadDocuments(workerDocuments, parsedDocuments.files, { allowPartial: true });
      nextIdentityDocuments = workerIdentity.mergeDocuments(previousIdentityDocuments, storedIdentityDocuments);
      storedDocument = storedIdentityDocuments.nationalId || null;
    } else {
      storedDocument = workerDocuments.uploadWorkerDocument({
        buffer: uploadedIdDoc.buffer,
        ext: uploadedIdDoc.ext,
      });
    }
  } catch (error) {
    return res.status(500).json({ success: false, message: 'ذخیره مدارک هویتی ممکن نشد.' });
  }
  let savedUser;
  try {
    savedUser = store.transaction(() => {
      const current = store.getUser(user.id);
      current.name = nextName;
      current.nationalId = nextNationalId;
      if (typeof birthDate === 'string') current.birthDate = nextBirthDate;
      if (nextAvatar) current.avatar = nextAvatar;
      if (storedDocument) assignDocument(current, storedDocument.documentId);
      current.workerIdentityDocuments = typedSubmission ? nextIdentityDocuments : {};
      current.address = typeof address === 'string' ? address.trim().slice(0, 300) : current.address;
      current.city = typeof city === 'string' ? city.trim().slice(0, 80) : current.city;
      current.skills = Array.isArray(skills) ? skills.slice(0, 20).map(s => String(s).slice(0, 40)) : current.skills;
      current.bankSheba = nextBankSheba;
      if (nextGender) current.gender = nextGender;
      current.status = workerIdentity.submissionStatus(current.status, nextIdentityDocuments, Object.keys(storedIdentityDocuments), previousIdentityDocuments);
      current.isProfileComplete = true;
      return store.updateUser(current);
    });
  } catch (error) {
    workerIdentity.deleteDocuments(workerDocuments, [
      ...(storedDocument ? [storedDocument.documentId] : []),
      ...Object.values(storedIdentityDocuments).map(doc => doc.documentId),
    ]);
    return res.status(500).json({ success: false, message: 'ذخیره مدارک هویتی ممکن نشد.' });
  }
  const retainedDocumentIds = new Set(Object.values(nextIdentityDocuments).map(doc => doc.documentId));
  workerIdentity.deleteDocuments(workerDocuments, [
    previousDocument.idDoc,
    ...Object.values(previousIdentityDocuments).map(doc => doc.documentId),
  ].filter(id => id && !retainedDocumentIds.has(id)));
  if (previousDocument.hadPath && (!typedSubmission || storedDocument)) {
    try {
      workerDocuments.discardLegacyPath(previousDocument.idDocPath);
    } catch (error) {
      // The old path is no longer referenced by the worker record.
    }
  }
  res.json({
    success: true,
    user: publicUser(savedUser),
    message: typedSubmission
      ? (Object.keys(storedIdentityDocuments).length ? 'مدارک انتخاب‌شده جایگزین شد و برای بررسی ارسال شد.' : 'اطلاعات متخصص ذخیره شد و وضعیت مدارک قبلی حفظ شد.')
      : 'مدرک قبلی ثبت شد؛ برای تکمیل احراز هویت هر سه مدرک را در نسخه جدید اپ ارسال کنید.'
  });
});

function sendWorkerComplianceResult(res, result, successPayload = {}) {
  if (result && ['ok', 'duplicate'].includes(result.code)) return res.json({ success: true, ...successPayload, ...(result.code === 'duplicate' ? { idempotent: true } : {}) });
  const map = {
    invalid: [400, 'اطلاعات ارسالی معتبر نیست.'],
    stale: [409, 'اطلاعات تغییر کرده است؛ صفحه را تازه‌سازی کنید.'],
    'agreement-unavailable': [409, 'قرارداد منتشرشده یا مبلغ ضمانت با تنظیمات جاری مطابقت ندارد.'],
    'agreement-required': [409, 'ابتدا باید قرارداد جاری را مطالعه و بپذیرید.'],
    'already-pending': [409, 'درخواست ضمانت قبلی هنوز در حال بررسی است.'],
    'not-allowed': [409, 'در این وضعیت امکان ثبت کد رهگیری وجود ندارد.'],
    missing: [404, 'درخواست ضمانت پیدا نشد.'],
    'official-verification-required': [409, 'تأیید سفته الکترونیکی فقط پس از بررسی در مرجع رسمی و ثبت شناسه بررسی ممکن است.'],
    'invalid-transition': [409, 'این تغییر وضعیت در مرحله فعلی مجاز نیست.'],
  };
  const [status, message] = map[result?.code] || [409, 'عملیات قابل انجام نیست.'];
  return res.status(status).json({ success: false, code: result?.code || 'COMPLIANCE_ERROR', message });
}

app.get('/api/workers/me/identity-documents', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return res.status(403).json({ success: false, message: 'این بخش مخصوص متخصص است.' });
  const summary = workerIdentity.summarizeDocuments(user.workerIdentityDocuments);
  const identityDocuments = Object.fromEntries(workerIdentity.KINDS.map(kind => [
    kind,
    { present: summary[kind].present, review: summary[kind].review },
  ]));
  res.set('Cache-Control', 'private, no-store');
  return res.json({ success: true, identityDocuments });
});

app.get('/api/workers/me/compliance', (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return res.status(403).json({ success: false, message: 'این بخش مخصوص متخصص است.' });
  return res.json({ success: true, compliance: store.workerCompliance.workerView(user.id) });
});

app.post('/api/workers/me/agreement-acceptance', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return res.status(403).json({ success: false, message: 'این بخش مخصوص متخصص است.' });
  if (!['APPROVED', 'ACTIVE'].includes(user.status)) return res.status(403).json({ success: false, code: 'IDENTITY_NOT_APPROVED', message: 'ابتدا باید مدارک هویتی شما تأیید شود.' });
  const result = store.workerCompliance.acceptAgreement(user.id, req.body || {});
  return sendWorkerComplianceResult(res, result, { acceptedAt: result.acceptedAt, version: result.version, compliance: store.workerCompliance.workerView(user.id) });
});

app.post('/api/workers/me/guarantees/paper', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return res.status(403).json({ success: false, message: 'این بخش مخصوص متخصص است.' });
  if (!['APPROVED', 'ACTIVE'].includes(user.status)) return res.status(403).json({ success: false, code: 'IDENTITY_NOT_APPROVED', message: 'ابتدا باید مدارک هویتی شما تأیید شود.' });
  const parsed = parseIdDocFile((req.body || {}).document);
  if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
  let stored;
  try { stored = workerGuaranteeDocuments.uploadWorkerDocument({ buffer: parsed.buffer, ext: parsed.ext }); }
  catch { return res.status(500).json({ success: false, message: 'ذخیره امن تصویر سفته ممکن نشد.' }); }
  let result;
  try {
    result = store.workerCompliance.createPaperGuarantee(user.id, {
      documentId: stored.documentId, deliveryMethod: req.body.deliveryMethod, trackingCode: req.body.trackingCode,
    });
  } catch (error) {
    try { workerGuaranteeDocuments.deleteWorkerDocument(stored.documentId); } catch { /* private orphan cleanup is best-effort */ }
    throw error;
  }
  if (result.code !== 'ok') {
    try { workerGuaranteeDocuments.deleteWorkerDocument(stored.documentId); } catch { /* orphaned file remains private */ }
    return sendWorkerComplianceResult(res, result);
  }
  return res.status(201).json({ success: true, guarantee: result.guarantee, compliance: store.workerCompliance.workerView(user.id) });
});

app.post('/api/workers/me/guarantees/electronic', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return res.status(403).json({ success: false, message: 'این بخش مخصوص متخصص است.' });
  if (!['APPROVED', 'ACTIVE'].includes(user.status)) return res.status(403).json({ success: false, code: 'IDENTITY_NOT_APPROVED', message: 'ابتدا باید مدارک هویتی شما تأیید شود.' });
  const result = store.workerCompliance.createElectronicGuarantee(user.id, req.body || {});
  if (result.code !== 'ok') return sendWorkerComplianceResult(res, result);
  return res.status(201).json({ success: true, guarantee: result.guarantee, compliance: store.workerCompliance.workerView(user.id) });
});

app.put('/api/workers/me/guarantees/tracking', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return res.status(403).json({ success: false, message: 'این بخش مخصوص متخصص است.' });
  const result = store.workerCompliance.updateTracking(user.id, req.body || {});
  if (result.code !== 'ok') return sendWorkerComplianceResult(res, result);
  return res.json({ success: true, guarantee: result.guarantee, compliance: store.workerCompliance.workerView(user.id) });
});

// ------------------- پیشنهاد کاری متخصص -------------------
// متخصص بازهٔ آزاد و درصدی از تعرفه را ثبت می‌کند؛ مشتری می‌بیند و با مسیر عادی سفارش (نقل‌قول امضاشده) رزرو می‌کند.
// درصد هرگز از مشتری گرفته نمی‌شود و فقط از رکورد پیشنهاد در سرور خوانده می‌شود.
// خدمت‌هایی که فقط متخصصِ دارای صلاحیت (کلید مدیر، پیش‌فرض خاموش) انجام می‌دهد: شناسهٔ خدمت ← کلید صلاحیت.
const QUALIFIED_SERVICES = Object.freeze({ patient_companion: 'patient_companion' });
function workerQualifiedFor(serviceId, worker) {
  const feature = QUALIFIED_SERVICES[serviceId];
  return !feature || Boolean(worker && store.featureSwitches.isWorkerEnabled(feature, worker.id));
}
function hasQualifiedWorker(serviceId) {
  return store.listUsers('WORKER').some((user) => (user.status === 'APPROVED' || user.status === 'ACTIVE')
    && (!ENFORCE_WORKER_COMPLIANCE || store.workerCompliance.isEligible(user.id)) && workerQualifiedFor(serviceId, user));
}
/** خدمت برای سفارش تازه باز است: خاموش نشده و (اگر صلاحیتی است) حداقل یک متخصص تأییدشده دارد. */
function isServiceOrderable(serviceId) {
  if (!store.serviceSwitches.isEnabled(serviceId)) return false;
  return !Object.hasOwn(QUALIFIED_SERVICES, serviceId) || hasQualifiedWorker(serviceId);
}
const SERVICE_DISABLED_BODY = { success: false, code: 'SERVICE_DISABLED', message: 'این خدمت فعلاً توسط مدیریت غیرفعال شده است.' };
function isServiceDisabledIn(body) {
  const id = body && typeof body === 'object' ? (typeof body.serviceId === 'string' ? body.serviceId.trim() : '') : '';
  return Boolean(id) && !isServiceOrderable(id);
}
setOfferResolver(({ offerId, serviceId, now }) => {
  // درخواست ساعت دلخواه: فقط در پذیرش متخصص قابل نقل‌قول است؛ مشتری با این شناسه قیمت نمی‌گیرد.
  if (typeof offerId === 'string' && offerId.startsWith('CRQ-')) {
    const request = store.customerRequests.get(offerId);
    if (!isAcceptingCustomerRequest() || !request || request.status !== 'OPEN' || Date.parse(request.endAt) <= now.getTime()
      || request.serviceId !== serviceId || !isServiceOrderable(request.serviceId)) {
      throw new QuoteError('OFFER_UNAVAILABLE', 'این درخواست دیگر در دسترس نیست.');
    }
    return { basisPoints: request.adjustmentBasisPoints };
  }
  const offer = store.workerOffers.get(offerId);
  if (!offer || offer.status !== 'OPEN' || Date.parse(offer.endAt) <= now.getTime() || offer.serviceId !== serviceId || !isServiceOrderable(offer.serviceId)) {
    throw new QuoteError('OFFER_UNAVAILABLE', 'این پیشنهاد دیگر در دسترس نیست.');
  }
  const worker = store.getUser(offer.workerId);
  if (!worker || (worker.status !== 'APPROVED' && worker.status !== 'ACTIVE')
    || (ENFORCE_WORKER_COMPLIANCE && !store.workerCompliance.isEligible(worker.id))
    || !store.featureSwitches.isWorkerEnabled('offers', worker.id) || !workerQualifiedFor(offer.serviceId, worker)) {
    throw new QuoteError('OFFER_UNAVAILABLE', 'این پیشنهاد دیگر در دسترس نیست.');
  }
  return { basisPoints: offer.adjustmentBasisPoints };
});
setTierResolver((tier) => store.tierPricingPolicy.basisPointsFor(tier));
// کد تخفیف درصدی: اعتبار هنگام نقل‌قول و تأیید سفارش بررسی می‌شود؛ مصرف در ثبت سفارش انجام می‌شود.
const { STAIR_SERVICE, RATE_LABELS: stairLabels, validRates: validStairRates } = require('./pricing/staircase');
require('./pricing/orderQuote').setStaircaseResolver(key => store.staircaseTariffs.read(key));
setPromoResolver((code) => {
  const row = store.discountCodes.find(code);
  if (!row || row.active !== 1) throw new QuoteError('PROMO_INVALID', 'کد تخفیف معتبر نیست.');
  if (row.expiresAt && Date.parse(row.expiresAt) <= Date.now()) throw new QuoteError('PROMO_EXPIRED', 'مهلت این کد تخفیف تمام شده است.');
  if (row.maxUses != null && row.usedCount >= row.maxUses) throw new QuoteError('PROMO_EXHAUSTED', 'ظرفیت این کد تخفیف تمام شده است.');
  return { id: 'promo:' + row.code, basisPoints: row.basisPoints };
});

setDirectRequestResolver((workerId) => {
  const worker = store.getUser(workerId);
  if (!worker || worker.role !== 'WORKER' || (worker.status !== 'APPROVED' && worker.status !== 'ACTIVE')
    || (ENFORCE_WORKER_COMPLIANCE && !store.workerCompliance.isEligible(worker.id))) {
    throw new QuoteError('INPUT_INVALID', 'متخصص انتخاب‌شده برای درخواست طلایی در دسترس نیست.');
  }
  return store.tierPricingPolicy.goldenRequest();
});

function workerTierKey(workerId) {
  const account = store.getUserPoints(workerId);
  return account && account.tierKey ? account.tierKey : 'gray';
}

function workerOfferView(offer) {
  const preview = previewOfferPrice(offer.serviceId, offer.adjustmentBasisPoints, new Date());
  return {
    id: offer.id,
    serviceId: offer.serviceId,
    startAt: offer.startAt,
    endAt: offer.endAt,
    adjustmentBasisPoints: offer.adjustmentBasisPoints,
    status: offer.status,
    createdAt: offer.createdAt,
    ...(preview ? { currencyUnit: preview.currencyUnit, quantity: preview.quantity, tariffTotal: preview.tariffTotal, total: preview.total } : {}),
  };
}

function sendOfferError(res, error) {
  if (error instanceof OfferError) {
    const status = error.code === 'INPUT_INVALID' || error.code === 'PRICE_OUT_OF_RANGE' ? 400 : 409;
    return res.status(status).json({ success: false, code: error.code, message: error.message });
  }
  throw error;
}

function requireApprovedWorker(req, res) {
  const authUser = requireUser(req, res);
  if (!authUser) return null;
  if (authUser.role !== 'WORKER') {
    res.status(403).json({ success: false, message: 'این بخش فقط برای متخصص است.' });
    return null;
  }
  if (authUser.status !== 'APPROVED' && authUser.status !== 'ACTIVE') {
    res.status(403).json({ success: false, message: 'حساب متخصص شما هنوز تایید نشده است.' });
    return null;
  }
  return authUser;
}

function workerComplianceFailure(worker) {
  if (!ENFORCE_WORKER_COMPLIANCE) return null;
  const state = store.workerCompliance.workerView(worker.id);
  if (!state.agreementAvailable || !state.agreementMatchesSettings || !state.agreementAccepted) {
    return { code: 'WORKER_AGREEMENT_REQUIRED', message: 'برای دریافت سفارش، مطالعه و پذیرش نسخه جاری قرارداد همکاری الزامی است.' };
  }
  if (!state.guaranteeApproved) {
    return { code: 'WORKER_GUARANTEE_REQUIRED', message: 'برای دریافت سفارش، تأیید نهایی سفته یا ضمانت متخصص الزامی است.' };
  }
  return null;
}

function requireOrderEligibleWorker(req, res) {
  const worker = requireApprovedWorker(req, res);
  if (!worker) return null;
  const failure = workerComplianceFailure(worker);
  if (failure) { res.status(403).json({ success: false, ...failure }); return null; }
  return worker;
}

app.get('/api/workers/me/offers', (req, res) => {
  const worker = requireOrderEligibleWorker(req, res);
  if (!worker) return;
  res.set('Cache-Control', 'no-store');
  const tierKey = workerTierKey(worker.id);
  const { maxBasisPointsForTier } = require('./workerOffers');
  const policy = store.offerPolicy.bounds();
  const enabled = store.featureSwitches.isWorkerEnabled('offers', worker.id);
  res.json({
    success: true,
    enabled,
    ...(enabled ? {} : { disabledMessage: 'ثبت قیمت پیشنهاد برای حساب شما توسط مدیریت غیرفعال شده است. برای اطلاعات بیشتر با پشتیبانی تماس بگیرید.' }),
    minBasisPoints: policy.minBps,
    maxBasisPoints: maxBasisPointsForTier(tierKey, policy),
    offers: store.workerOffers.listForWorker(worker.id).map(workerOfferView),
  });
});

app.post('/api/workers/me/offers', (req, res) => {
  const worker = requireOrderEligibleWorker(req, res);
  if (!worker) return;
  if (resolvePricingMode() !== 'server') {
    return res.status(409).json({ success: false, code: 'PRICING_UNAVAILABLE', message: 'ثبت پیشنهاد قیمتی در این حالت فعال نیست.' });
  }
  if (!store.featureSwitches.isWorkerEnabled('offers', worker.id)) {
    return res.status(403).json({ success: false, code: 'FEATURE_DISABLED', message: 'ثبت قیمت پیشنهاد برای حساب شما توسط مدیریت غیرفعال شده است.' });
  }
  try {
    const now = new Date();
    const input = validateOfferInput(req.body, { tierKey: workerTierKey(worker.id), now, policy: store.offerPolicy.bounds() });
    if (!isServiceOrderable(input.serviceId)) return res.status(409).json(SERVICE_DISABLED_BODY);
    if (!workerQualifiedFor(input.serviceId, worker)) return res.status(403).json({ success: false, code: 'NOT_QUALIFIED', message: 'برای این خدمت صلاحیت شما توسط مدیریت تأیید نشده است.' });
    if (!previewOfferPrice(input.serviceId, input.adjustmentBasisPoints, now)) {
      return res.status(409).json({ success: false, code: 'SERVICE_NOT_IN_TARIFF', message: 'این خدمت در تعرفهٔ فعلی نیست.' });
    }
    const offer = store.workerOffers.create(worker.id, input, now);
    return res.status(201).json({ success: true, offer: workerOfferView(offer) });
  } catch (error) {
    return sendOfferError(res, error);
  }
});

app.delete('/api/workers/me/offers/:offerId', (req, res) => {
  const worker = requireApprovedWorker(req, res);
  if (!worker) return;
  if (!store.workerOffers.cancel(req.params.offerId, worker.id)) {
    return res.status(409).json({ success: false, code: 'OFFER_NOT_OPEN', message: 'این پیشنهاد دیگر قابل لغو نیست.' });
  }
  res.json({ success: true });
});

// ------------------- درخواست ساعت دلخواه مشتری (تبصرهٔ مصوب ۸ نوامبر ۲۰۲۶) -------------------
// تنها مسیری که درصد قیمت را از مشتری می‌پذیرد؛ درصد فقط در بازهٔ حدود مشتری و به‌صورت رکورد سرور ذخیره می‌شود.
// سفارش عادی (`/api/pricing/quote`، `/api/orders`) این درصد را نمی‌پذیرد.
app.post('/api/customer/requests', (req, res) => {
  const customer = requireUser(req, res);
  if (!customer) return;
  if (customer.role !== 'CUSTOMER') return res.status(403).json({ success: false, code: 'NOT_CUSTOMER', message: 'فقط مشتری می‌تواند درخواست ثبت کند.' });
  if (resolvePricingMode() !== 'server') return res.status(409).json({ success: false, code: 'PRICING_UNAVAILABLE', message: 'ثبت درخواست قیمتی در این حالت فعال نیست.' });
  try {
    const now = new Date();
    const input = store.customerRequests.validate(req.body, now, store.customerRequestPolicy.bounds());
    const minHours = input.serviceId === 'hourly_labor' ? customerRequestDurationPolicy.hourly_labor : 1;
    if (input.serviceId === 'hourly_labor' && Date.parse(input.endAt) - Date.parse(input.startAt) < minHours * 3600000) {
      return res.status(400).json({ success: false, code: 'REQUEST_MINIMUM_HOURS', message: 'درخواست کارگر ساعتی باید حداقل ۴ ساعت باشد.' });
    }
    const body = req.body || {};
    const address = typeof body.address === 'string' ? body.address.trim().slice(0, 300) : '';
    if (!address) return res.status(400).json({ success: false, code: 'ADDRESS_REQUIRED', message: 'آدرس خدمت را وارد کنید.' });
    const addressNotes = typeof body.addressNotes === 'string' ? body.addressNotes.trim().slice(0, 300) : '';
    const genderPreference = body.genderPreference === undefined ? 'NO_PREFERENCE' : String(body.genderPreference);
    if (!['FEMALE', 'MALE', 'NO_PREFERENCE'].includes(genderPreference)) {
      return res.status(400).json({ success: false, code: 'GENDER_INVALID', message: 'ترجیح جنسیت معتبر نیست.' });
    }
    if (!isServiceOrderable(input.serviceId)) return res.status(409).json(SERVICE_DISABLED_BODY);
    if (!previewOfferPrice(input.serviceId, input.adjustmentBasisPoints, now)) {
      return res.status(409).json({ success: false, code: 'SERVICE_NOT_IN_TARIFF', message: 'این خدمت در تعرفهٔ فعلی نیست.' });
    }
    const request = store.customerRequests.create(customer.id, input, now, { address, addressNotes, genderPreference });
    return res.status(201).json({ success: true, request: customerRequestView(request) });
  } catch (error) {
    return sendOfferError(res, error);
  }
});

// درخواست‌های باز برای متخصص آماده: فقط خدمت‌های دارای صلاحیت او و جنسیت مطابق ترجیح مشتری. آدرس قبل از پذیرش نمایش داده نمی‌شود.
app.get('/api/workers/me/customer-requests', (req, res) => {
  const worker = requireOrderEligibleWorker(req, res);
  if (!worker) return;
  res.set('Cache-Control', 'no-store');
  const rows = store.customerRequests.listOpenForWorker(new Date(), worker, (serviceId, w) => workerQualifiedFor(serviceId, w) && isServiceOrderable(serviceId));
  res.json({ success: true, requests: rows.slice(0, 50).map((r) => { const v = customerRequestView(r); return { id: v.id, serviceId: v.serviceId, startAt: v.startAt, endAt: v.endAt, total: v.total, genderPreference: r.genderPreference || 'NO_PREFERENCE', createdAt: v.createdAt }; }) });
});

// پذیرش درخواست ساعت دلخواه توسط متخصص: سفارش با قیمت ذخیره‌شدهٔ همان درخواست ساخته می‌شود (فقط سرور قیمت را می‌دهد).
function tehranClockText(ms) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms));
  const pick = (type) => parts.find((item) => item.type === type)?.value || '00';
  return `${pick('hour')}:${pick('minute')}`;
}
function tehranJalaliDateText(ms) {
  const wall = tehranWallParts(ms);
  const [jy, jm, jd] = gregorianToJalali(wall.year, wall.month, wall.day);
  return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}
class RequestBookingFailed extends Error {}
app.post('/api/workers/me/customer-requests/:requestId/accept', (req, res) => {
  const worker = requireOrderEligibleWorker(req, res);
  if (!worker) return;
  const now = new Date();
  const request = store.customerRequests.get(req.params.requestId);
  if (!request) return res.status(404).json({ success: false, code: 'REQUEST_NOT_FOUND', message: 'درخواست پیدا نشد.' });
  if (request.status !== 'OPEN' || Date.parse(request.endAt) <= now.getTime()) {
    return res.status(409).json({ success: false, code: 'REQUEST_NOT_OPEN', message: 'این درخواست دیگر باز نیست.' });
  }
  if (!isServiceOrderable(request.serviceId)) return res.status(409).json(SERVICE_DISABLED_BODY);
  if (!workerQualifiedFor(request.serviceId, worker)) {
    return res.status(403).json({ success: false, code: 'NOT_QUALIFIED', message: 'برای این خدمت صلاحیت شما تأیید نشده است.' });
  }
  const wanted = request.genderPreference;
  if (wanted && wanted !== 'NO_PREFERENCE' && wanted !== worker.gender) {
    return res.status(403).json({ success: false, code: 'GENDER_MISMATCH', message: 'این درخواست مطابق جنسیت ترجیحی مشتری نیست.' });
  }
  let serverPriced;
  let quantity;
  try {
    quantity = quantityForWindow(request.serviceId, request.startAt, request.endAt, now);
    const orderBody = { serviceId: request.serviceId, quantity, options: { offerId: request.id } };
    const quote = withCustomerRequestAcceptance(() => issueOrderQuote(orderBody, now));
    serverPriced = withCustomerRequestAcceptance(() => confirmOrderQuote({ ...orderBody, quoteToken: quote.quoteToken, confirmedTotal: quote.total }, now));
  } catch (error) {
    const mapped = mapPricingError(error);
    return res.status(mapped.status).json(mapped.body);
  }
  const customer = store.getUser(request.customerId);
  const orderId = createOrderId();
  const newOrder = {
    id: orderId,
    customerId: request.customerId,
    customerName: customer?.name || 'کاربر مشتری',
    customerPhone: customer?.phone || '',
    customerAvatar: customer?.avatar || '',
    serviceTitle: 'درخواست ساعت دلخواه',
    serviceId: request.serviceId,
    durationHours: typeof quantity === 'number' ? quantity : null,
    genderPreference: request.genderPreference || null,
    serviceOptions: {},
    addressNotes: request.addressNotes || null,
    recurringFrequency: null,
    customerTier: null,
    pricing: serverPriced.pricing,
    address: request.address,
    date: tehranJalaliDateText(Date.parse(request.startAt)),
    time: tehranClockText(Date.parse(request.startAt)),
    price: serverPriced.price,
    notes: '',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    paymentMethod: 'CASH',
    cleanerId: null,
    cleanerName: null,
    cleanerAvatar: null,
    cleanerPhone: null,
    expectedStartAt: request.startAt,
    clientRequestId: null,
    createdAt: now.toISOString(),
  };
  try {
    const order = store.transaction(() => {
      // اول پذیرش اتمی درخواست؛ اگر کسی زودتر گرفته باشد، هیچ سفارشی ساخته نمی‌شود.
      if (!store.customerRequests.accept(request.id, worker.id, orderId, now)) throw new RequestBookingFailed('REQUEST_NOT_OPEN');
      const created = store.createOrder(newOrder);
      const accepted = store.tryAcceptOrder(created.id, worker);
      if (accepted.code !== 'ok') throw new RequestBookingFailed(accepted.code === 'wallet-debt' ? 'WORKER_WALLET_DEBT' : 'REQUEST_NOT_OPEN');
      return accepted.order;
    });
    return res.status(201).json({ success: true, order: { id: order.id, status: order.status, price: order.price, address: order.address, date: order.date, time: order.time } });
  } catch (error) {
    if (error instanceof RequestBookingFailed) {
      return res.status(409).json({ success: false, code: error.message, message: error.message === 'WORKER_WALLET_DEBT' ? 'بدهی کیف پول شما مانع پذیرش است.' : 'این درخواست دیگر باز نیست.' });
    }
    throw error;
  }
});

// حدود درصد قابل انتخاب مشتری؛ فقط برای نمایش فرم است و سرور همین حدود را دوباره بررسی می‌کند.
app.get('/api/customer/request-bounds', (req, res) => {
  const requireCustomer = requireUser(req, res);
  if (!requireCustomer) return;
  const b = store.customerRequestPolicy.bounds();
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, minPercent: b.minBps / 100, maxPercent: b.maxBps / 100 });
});

app.get('/api/customer/requests', (req, res) => {
  const customer = requireUser(req, res);
  if (!customer) return;
  if (customer.role !== 'CUSTOMER') return res.status(403).json({ success: false, message: 'فقط مشتری درخواست‌های خودش را می‌بیند.' });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, requests: store.customerRequests.listForCustomer(customer.id).map(customerRequestView) });
});

app.delete('/api/customer/requests/:requestId', (req, res) => {
  const customer = requireUser(req, res);
  if (!customer) return;
  if (customer.role !== 'CUSTOMER') return res.status(403).json({ success: false, message: 'فقط مشتری می‌تواند درخواست خودش را لغو کند.' });
  if (!store.customerRequests.cancel(req.params.requestId, customer.id)) {
    return res.status(409).json({ success: false, code: 'REQUEST_NOT_OPEN', message: 'این درخواست دیگر قابل لغو نیست.' });
  }
  res.json({ success: true });
});

function customerRequestView(request) {
  const preview = previewOfferPrice(request.serviceId, request.adjustmentBasisPoints, new Date());
  return {
    id: request.id,
    serviceId: request.serviceId,
    startAt: request.startAt,
    endAt: request.endAt,
    adjustmentBasisPoints: request.adjustmentBasisPoints,
    status: request.status,
    total: preview ? preview.total : null,
    createdAt: request.createdAt,
  };
}

// فهرست پیشنهادهای باز برای مشتری: بدون تلفن و اطلاعات تماس متخصص.
app.get('/api/offers', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری پیشنهادها را می‌بیند.', offers: [] });
  }
  res.set('Cache-Control', 'no-store');
  if (resolvePricingMode() !== 'server' || !store.featureSwitches.isGlobalEnabled('offers')) return res.json({ success: true, offers: [] });
  const now = new Date();
  const offers = [];
  for (const offer of store.workerOffers.listOpen(now)) {
    const worker = store.getUser(offer.workerId);
    if (!worker || (worker.status !== 'APPROVED' && worker.status !== 'ACTIVE')) continue;
    if (!store.featureSwitches.isWorkerEnabled('offers', worker.id)) continue;
    if (!isServiceOrderable(offer.serviceId) || !workerQualifiedFor(offer.serviceId, worker)) continue;
    const view = workerOfferView(offer);
    if (view.total == null) continue;
    const rating = store.workerRatingStats(worker.id);
    offers.push({
      ...view,
      worker: {
        name: worker.name || 'متخصص',
        avatar: worker.avatar || '',
        tierKey: workerTierKey(worker.id),
        ratingAverage: rating.average,
        ratingCount: rating.count,
      },
    });
  }
  res.json({ success: true, offers });
});

// پیش‌نمایش قیمت. مبلغ فقط از تعرفه همین استقرار محاسبه می‌شود.
// قیمت‌گیری بدون ورود (مصوب مالک ۹ نوامبر ۲۰۲۶ برای سایت‌های مشتری): فقط قیمت برمی‌گردد و
// هیچ داده کاربری در آن نیست. تعداد درخواست بی‌ورود به ازای هر IP محدود است.
const ANON_QUOTE_LIMIT = 30;
const ANON_QUOTE_WINDOW_MS = 10 * 60 * 1000;
const anonQuoteWindows = new Map();
function anonQuoteAllowed(req) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const window = anonQuoteWindows.get(key);
  if (!window || now - window.startedAt > ANON_QUOTE_WINDOW_MS) {
    anonQuoteWindows.set(key, { count: 1, startedAt: now });
    return true;
  }
  if (window.count >= ANON_QUOTE_LIMIT) return false;
  window.count += 1;
  return true;
}

// پکیج مواد شوینده فقط وقتی کلیدش روشن است پذیرفته می‌شود (پیش‌فرض خاموش؛ مدیر از پنل روشن می‌کند).
function detergentBlocked(body) {
  const options = body && typeof body === 'object' && body.options && typeof body.options === 'object' ? body.options : null;
  if (!options?.detergent || store.featureSwitches.isGlobalEnabled('detergent_package')) return false;
  return !(body.serviceId === STAIR_SERVICE && currentPricingRules().some(rule => rule.serviceId === STAIR_SERVICE && rule.staircaseKey));
}

app.post('/api/pricing/quote', (req, res) => {
  const authUser = authUserFromRequest(req);
  if (authUser) {
    if (authUser.status === 'BLOCKED') {
      return res.status(403).json({ success: false, code: 'ACCOUNT_BLOCKED', message: 'حساب شما مسدود شده است.' });
    }
    if (authUser.role !== 'CUSTOMER') {
      return res.status(403).json({ success: false, message: 'فقط مشتری می‌تواند قیمت را ببیند.' });
    }
  } else if (!anonQuoteAllowed(req)) {
    res.set('Retry-After', String(ANON_QUOTE_WINDOW_MS / 1000));
    return res.status(429).json({ success: false, code: 'RATE_LIMITED', message: 'تعداد درخواست قیمت بیش از حد مجاز است.' });
  }
  if (resolvePricingMode() !== 'server') {
    return res.status(409).json({
      success: false,
      code: 'PRICING_UNAVAILABLE',
      message: 'نمایش قیمت سرور در این حالت فعال نیست.',
    });
  }
  if (detergentBlocked(req.body)) return res.status(409).json({ success: false, code: 'FEATURE_DISABLED', message: 'پکیج مواد شوینده در این مجموعه فعال نیست.' });
  if (isServiceDisabledIn(req.body)) return res.status(409).json(SERVICE_DISABLED_BODY);
  try {
    const priced = issueOrderQuote(req.body || {}, new Date());
    return res.json({ success: true, quote: priced });
  } catch (error) {
    const mapped = mapPricingError(error);
    return res.status(mapped.status).json(mapped.body);
  }
});

// پیگیری عمومی سفارش با کد پیگیری (شناسه سفارش ORD-…). مصوب مالک ۹ نوامبر ۲۰۲۶ برای سایت‌های مشتری.
// فقط خلاصهٔ غیرشخصی برمی‌گردد: نام، تلفن، نشانی دقیق، متخصص و مبلغ هرگز در این پاسخ نیستند.
const TRACK_LIMIT = 60;
const TRACK_WINDOW_MS = 10 * 60 * 1000;
const trackWindows = new Map();
function trackAllowed(req) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const window = trackWindows.get(key);
  if (!window || now - window.startedAt > TRACK_WINDOW_MS) {
    trackWindows.set(key, { count: 1, startedAt: now });
    return true;
  }
  if (window.count >= TRACK_LIMIT) return false;
  window.count += 1;
  return true;
}

app.get('/api/track/:code', (req, res) => {
  if (!trackAllowed(req)) {
    res.set('Retry-After', String(TRACK_WINDOW_MS / 1000));
    return res.status(429).json({ success: false, code: 'RATE_LIMITED', message: 'تعداد درخواست پیگیری بیش از حد مجاز است.' });
  }
  const code = String(req.params.code || '').trim();
  const order = /^ORD-[0-9A-Z]+-[0-9a-f]{8}$/.test(code) ? store.getOrder(code) : null;
  if (!order) {
    return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'سفارشی با این کد پیدا نشد.' });
  }
  return res.json({
    success: true,
    order: {
      trackingCode: order.id,
      status: order.status,
      serviceTitle: order.serviceTitle,
      date: order.date ?? null,
      dateLabel: orderScheduleDate(order).dateLabel,
      time: order.time ?? null,
      area: orderAreaFromAddress(order.address) || null,
      createdAt: order.createdAt ?? null,
    },
  });
});

// 5. سفارش جدید
app.post('/api/orders', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری می‌تواند سفارش ثبت کند.' });
  }
  const {
    userId,
    serviceTitle,
    serviceId,
    address,
    date,
    time,
    price,
    notes,
    customerName,
    customerPhone,
    durationHours,
    genderPreference,
    serviceOptions,
    addressNotes,
    recurringFrequency,
    customerTier,
    pricing,
    expectedStartAt,
    clientRequestId,
  } = req.body || {};
  if (userId && userId !== authUser.id) {
    return res.status(403).json({ success: false, message: 'ثبت سفارش برای کاربر دیگر مجاز نیست.' });
  }
  const user = authUser;
  const submittedLocation = req.body?.orderLocation;
  const orderLocation = normalizeOrderLocation(submittedLocation);
  if (submittedLocation != null && !orderLocation) {
    return res.status(400).json({ success: false, code: 'INVALID_ORDER_LOCATION', message: 'موقعیت انتخاب‌شده معتبر نیست.' });
  }
  const locationConflicts = (existing) => submittedLocation !== undefined &&
    !sameOrderLocation(orderLocation, store.orderLocationFor(existing.id));
  const locationConflictReply = () => res.status(409).json({
    success: false, code: 'ORDER_REQUEST_CONFLICT', message: 'این درخواست قبلاً با موقعیت دیگری ثبت شده است و موقعیت آن تغییر نمی‌کند.',
  });
  // کلید تکرارنشدنی ثبت سفارش (D-07): اختیاری برای اپ‌های قدیمی؛ مقدار بدشکل رد می‌شود.
  let storedClientRequestId = null;
  if (clientRequestId !== undefined && clientRequestId !== null && clientRequestId !== '') {
    if (typeof clientRequestId !== 'string' || !CLIENT_REQUEST_ID_PATTERN.test(clientRequestId)) {
      return res.status(400).json({ success: false, message: 'درخواست ثبت سفارش معتبر نیست. لطفاً دوباره تلاش کنید.' });
    }
    storedClientRequestId = clientRequestId;
  }
  const serverMode = resolvePricingMode() === 'server';
  let serverPriced = null;
  // بازیابی سفارش موجود به تعرفه جاری یا مهلت نقل‌قول وابسته نیست. سفارش جدید پایین‌تر اعتبارسنجی می‌شود.
  if (serverMode && storedClientRequestId) {
    const existing = store.findOrderByClientRequest(user.id, storedClientRequestId);
    if (existing) {
      if (locationConflicts(existing)) return locationConflictReply();
      try {
        const match = matchExistingServerOrder(req.body || {}, existing);
        if (match.conflict) {
          return res.status(409).json({
            success: false,
            code: 'ORDER_REQUEST_CONFLICT',
            message: 'این درخواست قبلاً با مبلغ دیگری ثبت شده است و مبلغ آن تغییر نمی‌کند.',
          });
        }
      } catch (error) {
        const mapped = mapPricingError(error);
        return res.status(mapped.status).json(mapped.body);
      }
      return res.json({ success: true, order: customerOrderView(existing), duplicate: true });
    }
  }
  if (detergentBlocked(req.body)) return res.status(409).json({ success: false, code: 'FEATURE_DISABLED', message: 'پکیج مواد شوینده در این مجموعه فعال نیست.' });
  if (isServiceDisabledIn(req.body)) return res.status(409).json(SERVICE_DISABLED_BODY);
  if (serverMode) {
    try {
      serverPriced = confirmOrderQuote(req.body || {}, new Date());
    } catch (error) {
      const mapped = mapPricingError(error);
      return res.status(mapped.status).json(mapped.body);
    }
  }
  if (storedClientRequestId) {
    const existing = store.findOrderByClientRequest(user.id, storedClientRequestId);
    if (existing) {
      if (locationConflicts(existing)) return locationConflictReply();
      if (serverPriced && serverRequestConflicts(existing, serverPriced)) {
        return res.status(409).json({
          success: false,
          code: 'ORDER_REQUEST_CONFLICT',
          message: 'این درخواست قبلاً با مبلغ دیگری ثبت شده است و مبلغ آن تغییر نمی‌کند.',
        });
      }
      return res.json({ success: true, order: customerOrderView(existing), duplicate: true });
    }
  }
  const orderAddress = typeof address === 'string' ? address.trim().slice(0, 500) : '';
  if (!orderAddress) {
    return res.status(400).json({ success: false, message: 'آدرس سفارش الزامی است.' });
  }
  const parsedPrice = serverPriced ? serverPriced.price : parseOrderPrice(price);
  if (!serverPriced && parsedPrice == null) {
    return res.status(400).json({
      success: false,
      message: `مبلغ سفارش باید عدد صحیح بین ${MIN_ORDER_PRICE} و ${MAX_ORDER_PRICE} تومان باشد.`
    });
  }
  const storedDate = typeof date === 'string' ? date.trim().slice(0, 40) : '';
  const storedTime = typeof time === 'string' ? time.trim().slice(0, 40) : '';
  if (!storedDate || !storedTime) {
    return res.status(400).json({
      success: false,
      message: 'تاریخ و ساعت سفارش الزامی است.',
    });
  }
  const title =
    typeof serviceTitle === 'string' && serviceTitle.trim()
      ? serviceTitle.trim().slice(0, 120)
      : 'نظافت عادی منزل';
  const storedServiceId = typeof serviceId === 'string' ? serviceId.trim().slice(0, 80) : '';
  const requestedName = typeof customerName === 'string' ? customerName.trim().slice(0, 80) : '';
  const requestedPhone = kavenegarSms.normalizeIranMobile(customerPhone);
  const allowedGenders = ['FEMALE', 'MALE', 'NO_PREFERENCE'];
  const storedGender = allowedGenders.includes(genderPreference) ? genderPreference : null;
  const parsedDuration = typeof durationHours === 'number' ? durationHours : Number.NaN;
  const storedDuration = Number.isInteger(parsedDuration) && parsedDuration >= 1 && parsedDuration <= 24
    ? parsedDuration
    : null;
  const storedOptions = sanitizeServiceOptions(serverPriced?.isStaircase
    ? serverPriced.pricing.options : serviceOptions);
  const storedAddressNotes = typeof addressNotes === 'string' ? addressNotes.trim().slice(0, 300) : '';
  const frequencies = ['ONE_TIME', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'];
  const tiers = ['NEW', 'SILVER', 'GOLD', 'VIP'];
  const storedFrequency = frequencies.includes(recurringFrequency) ? recurringFrequency : null;
  const storedTier = tiers.includes(customerTier) ? customerTier : null;
  const storedPricing = serverPriced ? serverPriced.pricing : sanitizePricing(pricing);
  // زمان مورد انتظار ساختاریافته (D-50): اختیاری برای اپ‌های قدیمی؛ مقدار نامعتبر رد می‌شود. هیچ قانون زمانی اعمال نمی‌شود.
  let storedExpectedStartAt = null;
  if (expectedStartAt !== undefined && expectedStartAt !== null && expectedStartAt !== '') {
    storedExpectedStartAt = normalizeIsoTimestamp(expectedStartAt);
    if (!storedExpectedStartAt) {
      return res.status(400).json({
        success: false,
        message: 'زمان انتخاب‌شده برای شروع کار معتبر نیست. لطفاً تاریخ و ساعت را دوباره انتخاب کنید.'
      });
    }
  }

  const newOrder = {
    id: createOrderId(),
    customerId: user.id,
    customerName: requestedName || user.name || 'کاربر مشتری',
    customerPhone: requestedPhone || user.phone,
    customerAvatar: user.avatar || '',
    serviceTitle: title,
    serviceId: storedServiceId || null,
    durationHours: storedDuration,
    genderPreference: storedGender,
    serviceOptions: storedOptions,
    addressNotes: storedAddressNotes || null,
    recurringFrequency: storedFrequency,
    customerTier: storedTier,
    pricing: storedPricing,
    address: orderAddress,
    ...(orderLocation ? { orderLocation } : {}),
    date: storedDate,
    time: storedTime,
    price: parsedPrice,
    notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    paymentMethod: 'CASH',
    cleanerId: null,
    cleanerName: null,
    cleanerAvatar: null,
    cleanerPhone: null,
    expectedStartAt: storedExpectedStartAt,
    clientRequestId: storedClientRequestId,
    createdAt: new Date().toISOString(),
    ...(storedPricing && storedPricing.requestedWorkerTier ? {
      requestedWorkerTier: storedPricing.requestedWorkerTier,
      tierPolicyVersion: storedPricing.tierPolicyVersion,
    } : {}),
    ...(storedPricing && storedPricing.directRequestWorkerId ? {
      directRequestWorkerId: storedPricing.directRequestWorkerId,
      directRequestExpiresAt: new Date(Date.now() + storedPricing.goldenRequestWindowMinutes * 60 * 1000).toISOString(),
      tierPolicyVersion: storedPricing.tierPolicyVersion,
    } : {}),
  };

  // رزرو پیشنهاد متخصص: پنجرهٔ زمانی باید کاملاً داخل بازهٔ پیشنهاد باشد.
  const offerId = serverPriced && serverPriced.pricing && serverPriced.pricing.options
    ? serverPriced.pricing.options.offerId
    : undefined;
  let offerWorker = null;
  if (offerId !== undefined) {
    const offer = store.workerOffers.get(offerId);
    const startMs = storedExpectedStartAt ? Date.parse(storedExpectedStartAt) : Number.NaN;
    const hours = storedDuration || 1;
    if (!offer || !Number.isFinite(startMs)
      || startMs < Date.parse(offer.startAt) || startMs + hours * 3600000 > Date.parse(offer.endAt)) {
      return res.status(409).json({
        success: false,
        code: 'OFFER_WINDOW_MISMATCH',
        message: 'زمان کار باید کاملاً داخل بازهٔ پیشنهاد متخصص باشد.',
      });
    }
    newOrder.time = tehranClockText(startMs);
    offerWorker = store.getUser(offer.workerId);
  }

  class OfferBookingFailed extends Error {}
  let savedOrder;
  try {
  // کد تخفیف فقط وقتی مصرف می‌شود که سفارش واقعاً ساخته شود؛ داخل همین تراکنش است و در خطا برمی‌گردد.
  const promoUsed = serverPriced && typeof req.body?.discountCode === 'string' && req.body.discountCode.trim() !== ''
    ? store.discountCodes.normalizeCode(req.body.discountCode)
    : null;
  savedOrder = store.transaction(() => {
    // بررسی دوباره داخل تراکنش: دو درخواست هم‌زمان با یک کلید فقط یک سفارش می‌سازند.
    const repeated = store.findOrderByClientRequest(user.id, storedClientRequestId);
    if (repeated) {
      if (locationConflicts(repeated)) return { locationConflict: true };
      if (serverPriced && serverRequestConflicts(repeated, serverPriced)) return { requestConflict: true };
      return repeated;
    }
    if (promoUsed && !store.discountCodes.consume(promoUsed)) {
      throw new QuoteError('PROMO_EXHAUSTED', 'ظرفیت این کد تخفیف تمام شده است.');
    }
    const order = store.createOrder(newOrder);
    if (offerId !== undefined) {
      store.addNotification(
        user.id,
        order.id,
        'ORDER_CREATED',
        'سفارش جدید ثبت شد',
        'سفارش شما با موفقیت ثبت شد و برای پذیرش متخصصان ارسال گردید.'
      );
    }
    if (offerId !== undefined) {
      if (!offerWorker || !store.workerOffers.book(offerId, order.id)) throw new OfferBookingFailed('OFFER_UNAVAILABLE');
      const accepted = store.tryAcceptOrder(order.id, offerWorker);
      if (accepted.code !== 'ok') throw new OfferBookingFailed(accepted.code === 'wallet-debt' ? 'WORKER_WALLET_DEBT' : 'OFFER_UNAVAILABLE');
      return accepted.order;
    }
    store.addNotification(
      user.id,
      order.id,
      'ORDER_CREATED',
      'سفارش ثبت شد',
      'سفارش ثبت شد و در انتظار متخصص است.'
    );
    return order;
  });
  } catch (error) {
    if (error instanceof OfferBookingFailed) {
      return res.status(409).json({
        success: false,
        code: 'OFFER_UNAVAILABLE',
        message: 'این پیشنهاد دیگر در دسترس نیست. لطفاً پیشنهاد دیگری انتخاب کنید.',
      });
    }
    if (error instanceof QuoteError) {
      const mapped = mapPricingError(error);
      return res.status(mapped.status).json(mapped.body);
    }
    throw error;
  }

  if (savedOrder && savedOrder.locationConflict) return locationConflictReply();
  if (savedOrder && savedOrder.requestConflict) {
    return res.status(409).json({
      success: false,
      code: 'ORDER_REQUEST_CONFLICT',
      message: 'این درخواست قبلاً با مبلغ دیگری ثبت شده است و مبلغ آن تغییر نمی‌کند.',
    });
  }
  res.json({ success: true, order: customerOrderView(savedOrder) });
});

// ------------------- نمای سفارش برای مشتری -------------------
// مشتری فقط با پشتیبانی تماس می‌گیرد؛ شماره متخصص در هیچ پاسخ مشتری فرستاده نمی‌شود (D-05).
function customerOrderView(order) {
  if (!order) return order;
  const { cleanerPhone, cancelQuote, cancelInitiator, cancelFault, ...rest } = order;
  const completion = store.completionFor(order);
  const orderLocation = store.orderLocationFor(order.id);
  return { ...rest, ...(orderLocation ? { orderLocation } : {}), ...orderScheduleDate(order), priceStatus: orderPriceStatus(order, undefined, completion), completion, extension: store.extensionFor(order), startPrompt: store.startPromptFor(order), startPromptEventId: store.startPromptEventId(order) };
}

// ------------------- نمای سفارش برای متخصص (حریم خصوصی مشتری) -------------------
// تلفن و آدرس دقیق مشتری فقط بعد از پذیرش موفق و فقط برای کار فعالِ همان متخصص فرستاده می‌شود.
const WORKER_ACTIVE_ORDER_STATUSES = ['ACCEPTED', 'IN_PROGRESS', 'CONFIRMED', 'ASSIGNED'];

/** محدوده عمومی: قالب قدیمی با محله شروع می‌شود؛ در قالب شهر-اول فقط محله ثبت‌شده در فهرست شهر قابل نمایش است. */
function orderAreaFromAddress(address) {
  const [first = '', second = ''] = String(address || '').split(/[،,]/).map(part => part.trim());
  if (!first || first.length > 40 || /[0-9۰-۹٠-٩]/.test(first)) return '';
  // City-first addresses expose a second segment only when it is a known public neighborhood.
  // Never expose an arbitrary street or other precise address segment before acceptance.
  const city = store.serviceAreas.read().cities.find(item => item.name === first);
  if (city && city.neighborhoods.includes(second) && second.length <= 40 && !/[0-9۰-۹٠-٩]/.test(second)) return second;
  return first;
}

function workerOrderCurrencyView(order) {
  const unit = order.pricing?.currencyUnit;
  return typeof unit === 'string' && unit.trim() ? { currencyUnit: unit } : {};
}

const CUSTOMER_PUBLIC_LEVELS = Object.freeze({
  silver: { label: 'نقره‌ای', summary: 'سطح نقره‌ای در برنامهٔ وفاداری پاک‌شو' },
  gold: { label: 'طلایی', summary: 'سطح طلایی در برنامهٔ وفاداری پاک‌شو' },
  gold_plus: { label: 'طلایی پلاس', summary: 'سطح ویژه در برنامهٔ وفاداری پاک‌شو' },
});

function publicTierBadge(order, workerId) {
  if (!workerId) return {};
  const viewer = workerTierKey(workerId);
  const defaultVisibility = viewer === 'silver' ? 'color' : ['gold', 'gold_plus'].includes(viewer) ? 'summary' : 'none';
  if (defaultVisibility === 'none') return {};
  const rule = store.rulesFor('visibility.customerTier');
  const configured = rule?.active ? rule.value?.[viewer] : undefined;
  const visibility = ['none', 'color', 'summary'].includes(configured) ? configured : defaultVisibility;
  if (visibility === 'none') return {};
  const tier = store.getUserPoints(order.customerId)?.tierKey;
  if (!Object.hasOwn(CUSTOMER_PUBLIC_LEVELS, tier)) return {};
  const { label, summary } = CUSTOMER_PUBLIC_LEVELS[tier];
  return { publicTierBadge: { tier, label, ...(visibility === 'summary' && defaultVisibility === 'summary' ? { summary } : {}) } };
}

/** سفارش باز برای فهرست «سفارش‌های جدید»: فقط اطلاعات لازم برای تصمیم پذیرش. */
function workerAvailableOrderView(order, workerId) {
  const area = orderAreaFromAddress(order.address);
  const priceStatus = orderPriceStatus(order);
  const minimumBaseAmount = priceStatus.status === 'hourly_pending' ? workerMinimumBaseAmount(order) : null;
  return {
    id: order.id,
    status: order.status,
    serviceId: order.serviceId ?? null,
    serviceTitle: order.serviceTitle,
    durationHours: order.durationHours ?? null,
    genderPreference: order.genderPreference ?? null,
    serviceOptions: order.serviceOptions ?? null,
    recurringFrequency: order.recurringFrequency ?? null,
    date: order.date,
    ...orderScheduleDate(order),
    time: order.time,
    price: order.price,
    ...workerOrderCurrencyView(order),
    paymentMethod: order.paymentMethod,
    requestedWorkerTier: order.requestedWorkerTier || null,
    directRequestWorkerId: order.directRequestWorkerId || null,
    priceStatus,
    ...(minimumBaseAmount == null ? {} : { minimumBaseAmount }),
    ...publicTierBadge(order, workerId),
    // notes (متن آزاد مشتری) قبل از پذیرش فرستاده نمی‌شود؛ ممکن است شماره یا اطلاعات خصوصی داشته باشد.
    createdAt: order.createdAt,
    area,
    address: area,
    addressNotes: null,
    customerName: typeof order.customerName === 'string' ? order.customerName : '',
    customerPhone: '',
    customerAvatar: '',
    cleanerId: null,
    cleanerName: null,
    cleanerAvatar: null,
  };
}

/** سفارش‌های خود متخصص: برای کار لغوشده/تمام‌شده تلفن و آدرس دقیق حذف می‌شود. */
/** نظر و برچسب‌های امتیاز مشتری برای متخصص فرستاده نمی‌شود (D-32)؛ فقط عدد امتیاز و زمان آن می‌ماند. */
function workerVisibleRatings(ratings) {
  if (!ratings || typeof ratings !== 'object') return ratings;
  const { customerComment, customerTags, ...visible } = ratings;
  return visible;
}

function workerAssignedOrderView(order) {
  const area = orderAreaFromAddress(order.address);
  // notes (یادداشت آزاد مشتری) در نمای کاری متخصص، حتی بعد از پذیرش، فرستاده نمی‌شود (D-05).
  // سطح و ریز قیمت مشتری، شناسه مشتری و شناسه لغوکننده به متخصص فرستاده نمی‌شود (D-05، D-41، D-06).
  const { notes, ratings, customerId, customerTier, pricing, cancelledBy, cancelQuote, cancelInitiator, cancelFault, ...rest } = order;
  // priceStatus همان مبلغی را نشان می‌دهد که completion.finalAmount (ورودی خود متخصص) یا فهرست سفارش‌های باز از قبل برای او دارد.
  const completion = store.completionFor(order);
  const workerVisible = { ...rest, ...publicTierBadge(order, order.cleanerId), ...orderScheduleDate(order), ...workerOrderCurrencyView(order), priceStatus: orderPriceStatus(order, undefined, completion), completion, extension: store.extensionFor(order), completionAcceptanceKey: store.completionAcceptanceKey(order) };
  if (ratings !== undefined) workerVisible.ratings = workerVisibleRatings(ratings);
  if (WORKER_ACTIVE_ORDER_STATUSES.includes(order.status)) {
    const orderLocation = order.cleanerId ? store.orderLocationFor(order.id) : null;
    return { ...workerVisible, ...(orderLocation ? { orderLocation } : {}), area, startReported: store.workerStartReported(order), startAcceptanceKey: store.startAcceptanceKey(order) };
  }
  return {
    ...workerVisible,
    area,
    address: area,
    addressNotes: null,
    customerPhone: '',
    customerAvatar: '',
  };
}

// برچسب فارسی وضعیت برای متن اعلان تغییر وضعیت (D-06)؛ همان برچسب‌های صفحه اعلان‌های اپ.
const ORDER_STATUS_LABELS = {
  PENDING: 'در انتظار متخصص',
  ACCEPTED: 'پذیرفته‌شده',
  CONFIRMED: 'تأیید شده',
  ASSIGNED: 'تخصیص متخصص',
  IN_PROGRESS: 'در حال انجام',
  COMPLETED: 'انجام شده',
  CANCELLED: 'لغو شده',
  CANCEL_REQUESTED: 'درخواست لغو در حال بررسی',
};

function orderStatusLabel(status) {
  return ORDER_STATUS_LABELS[status] || 'وضعیت جدید';
}

/** متخصص برای سپردن سفارش: باید وجود داشته باشد، متخصص باشد و تأییدشده و فعال باشد. */
function adminWorkerProblem(worker) {
  if (!worker || worker.role !== 'WORKER') return 'bad-cleaner';
  if (worker.status !== 'APPROVED' && worker.status !== 'ACTIVE') return 'unapproved';
  if (ENFORCE_WORKER_COMPLIANCE && !store.workerCompliance.isEligible(worker.id)) return 'compliance-required';
  return null;
}

function acceptConflictMessage(order, cleanerId) {
  const status = order && order.status;
  if (status === 'CANCELLED') return 'این سفارش توسط مشتری لغو شده است.';
  if (WORKER_ACTIVE_ORDER_STATUSES.includes(status)) {
    return order.cleanerId && order.cleanerId === cleanerId
      ? 'این سفارش قبلاً توسط شما پذیرفته شده است.'
      : 'این سفارش قبلاً توسط متخصص دیگری پذیرفته شده است.';
  }
  if (status === 'COMPLETED') return 'این سفارش انجام شده است و دیگر قابل پذیرش نیست.';
  return 'این سفارش در حال حاضر قابل پذیرش نیست.';
}

// 6. سفارش‌های آماده (متخصصین تایید شده)
app.get('/api/orders', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const authUser = requireUser(req, res);
  if (!authUser) return;
  store.finalizeDueCancelRequests();
  store.expireDueDirectRequests();
  if (authUser.role === 'CUSTOMER') {
    return res.json({ success: true, orders: store.getOrders({ customerId: authUser.id }).map(customerOrderView) });
  }
  if (authUser.role === 'WORKER') {
    const orders = store.getOrders({ cleanerId: authUser.id }).map((order) =>
      workerAssignedOrderView({ ...order, customerAvatar: '', cleanerAvatar: null })
    );
    return res.json({ success: true, orders });
  }
  return res.status(403).json({ success: false, message: 'دسترسی مجاز نیست.', orders: [] });
});

app.get('/api/orders/:orderId/customer-actions', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'این بخش فقط برای مشتری سفارش است.' });
  }
  const order = store.getOrder(req.params.orderId);
  if (!order || order.customerId !== user.id) {
    return res.status(404).json({ success: false, message: 'این سفارش برای حساب واردشده پیدا نشد. با شمارهٔ رزرو وارد شوید.' });
  }
  const startPrompt = store.startPromptFor(order);
  const startPromptEventId = store.startPromptEventId(order);
  return res.json({
    success: true,
    details: {
      status: order.status,
      startStatus: order.startStatus,
      agreedStartAt: order.agreedStartAt,
      start: startPrompt && startPromptEventId ? { kind: startPrompt, eventId: startPromptEventId } : null,
      completion: store.completionFor(order),
      extension: store.extensionFor(order),
      currencyUnit: order.pricing?.currencyUnit ?? null,
    },
  });
});

app.get('/api/orders/available', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'WORKER') {
    return res.status(403).json({ success: false, message: 'فقط متخصص به سفارش‌های باز دسترسی دارد.', orders: [] });
  }
  if (authUser.status !== 'APPROVED' && authUser.status !== 'ACTIVE') {
    return res.status(403).json({ success: false, message: 'حساب متخصص شما هنوز تایید نشده است.', orders: [] });
  }
  const complianceFailure = workerComplianceFailure(authUser);
  if (complianceFailure) return res.status(403).json({ success: false, ...complianceFailure, orders: [] });
  store.finalizeDueCancelRequests();
  store.expireDueDirectRequests();
  const availableOrders = store.getOrders({ status: 'PENDING' }).filter((order) => (
    (!order.directRequestWorkerId || order.directRequestWorkerId === authUser.id) &&
    workerQualifiedFor(order.serviceId, authUser) &&
    workerMeetsRequestedTier(workerTierKey(authUser.id), order.requestedWorkerTier)
  )).map((order) => workerAvailableOrderView(order, authUser.id));
  res.json({ success: true, orders: availableOrders });
});

// 7. پذیرش سفارش
app.put('/api/orders/:orderId/accept', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const authUser = requireUser(req, res);
  if (!authUser) return;
  const { orderId } = req.params;
  const cleanerId = req.body && req.body.cleanerId;
  if (cleanerId && cleanerId !== authUser.id) {
    return res.status(403).json({ success: false, message: 'پذیرش سفارش با شناسه متخصص دیگر مجاز نیست.' });
  }
  if (authUser.role !== 'WORKER') {
    return res.status(403).json({ success: false, message: 'فقط متخصص می‌تواند سفارش را بپذیرد.' });
  }

  const cleaner = authUser;

  if (!cleaner || (cleaner.status !== 'APPROVED' && cleaner.status !== 'ACTIVE')) {
    return res.status(403).json({ success: false, message: 'حساب متخصص شما هنوز تایید نشده است.' });
  }
  const complianceFailure = workerComplianceFailure(cleaner);
  if (complianceFailure) return res.status(403).json({ success: false, ...complianceFailure });

  store.expireDueDirectRequests();
  const target = store.getOrder(orderId);
  if (target && target.directRequestWorkerId && target.status === 'CANCELLED' && target.cancelReason === 'مهلت درخواست طلایی تمام شد.') {
    return res.status(409).json({ success: false, code: 'DIRECT_REQUEST_EXPIRED', message: 'مهلت این درخواست طلایی تمام شده است.' });
  }
  if (target && target.directRequestWorkerId && target.directRequestWorkerId !== cleaner.id) {
    return res.status(403).json({ success: false, code: 'DIRECT_REQUEST_FORBIDDEN', message: 'این سفارش فقط برای متخصص دیگری است.' });
  }
  if (target && !workerQualifiedFor(target.serviceId, cleaner)) {
    return res.status(403).json({ success: false, code: 'NOT_QUALIFIED', message: 'پذیرش این سفارش برای حساب شما مجاز نیست.' });
  }
  if (target && !workerMeetsRequestedTier(workerTierKey(cleaner.id), target.requestedWorkerTier)) {
    return res.status(403).json({ success: false, code: 'NOT_QUALIFIED', message: 'درجهٔ شما برای سطح قفل‌شدهٔ این سفارش کافی نیست.' });
  }
  const accepted = store.tryAcceptOrder(orderId, cleaner);
  if (accepted.code === 'wallet-debt') return res.status(409).json({success:false,code:'WORKER_WALLET_DEBT',message:'کیف پول شما بدهکار است؛ پیش از پذیرش سفارش تازه، بدهی کمیسیون را تسویه کنید.'});
  if (accepted.code === 'conflict' && target && target.directRequestWorkerId && store.getOrder(orderId).cancelReason === 'مهلت درخواست طلایی تمام شد.') {
    return res.status(409).json({ success: false, code: 'DIRECT_REQUEST_EXPIRED', message: 'مهلت این درخواست طلایی تمام شده است.' });
  }
  if (accepted.code === 'missing') return res.status(404).json({ success: false, message: 'سفارش یافت نشد' });
  if (accepted.code === 'conflict') {
    return res.status(400).json({ success: false, message: acceptConflictMessage(accepted.order, cleaner.id) });
  }
  res.json({ success: true, order: workerAssignedOrderView(accepted.order) });
});

app.put('/api/orders/:orderId/direct-request/decline', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'WORKER') {
    return res.status(403).json({ success: false, message: 'فقط متخصص هدف می‌تواند درخواست طلایی را رد کند.' });
  }
  store.expireDueDirectRequests();
  const target = store.getOrder(req.params.orderId);
  if (!target) return res.status(404).json({ success: false, message: 'سفارش یافت نشد.' });
  if (!target.directRequestWorkerId) {
    return res.status(400).json({ success: false, message: 'این سفارش درخواست طلایی نیست.' });
  }
  if (target.directRequestWorkerId !== authUser.id) {
    return res.status(403).json({ success: false, code: 'DIRECT_REQUEST_FORBIDDEN', message: 'این سفارش فقط برای متخصص دیگری است.' });
  }
  if (target.status === 'CANCELLED' && target.cancelReason === 'مهلت درخواست طلایی تمام شد.') {
    return res.status(409).json({ success: false, code: 'DIRECT_REQUEST_EXPIRED', message: 'مهلت این درخواست طلایی تمام شده است.' });
  }
  const declined = store.voidDirectRequest(target.id, { actorRole: 'worker', actorId: authUser.id, reason: 'declined' });
  if (declined.code === 'missing') return res.status(404).json({ success: false, message: 'سفارش یافت نشد.' });
  if (declined.code === 'bad-status') return res.status(409).json({ success: false, message: 'این درخواست دیگر قابل رد کردن نیست.' });
  return res.json({ success: true, order: workerAssignedOrderView(declined.order) });
});

// ثبت شروع کار: رویدادی مستقل از وضعیت اصلی سفارش و مستقل از سیاست مالی.
const START_ERROR_RESPONSES = {
  missing: [404, 'سفارش یافت نشد.'],
  forbidden: [403, 'این کار فقط برای طرف همین سفارش مجاز است.'],
  'bad-status': [400, 'این سفارش در وضعیت مجاز شروع کار نیست.'],
  invalid: [400, 'پاسخ نامعتبر است.'],
  'already-answered': [409, 'پاسخ قبلاً ثبت شده و تغییر آن نیازمند پشتیبانی است.'],
  'no-question': [409, 'در حال حاضر سؤالی درباره شروع کار ثبت نشده است.'],
  'stale-acceptance': [409, 'پذیرش این سفارش تغییر کرده است. اطلاعات تازه را بررسی کنید.'],
  'stale-decision': [409, 'زمینه تصمیم مدیریتی تغییر کرده است. سوابق تازه را بررسی کنید.'],
  'key-conflict': [409, 'شناسه درخواست قبلاً با محتوای دیگری استفاده شده است.'],
  'stale-prompt': [409, 'گزارش شروع کار تغییر کرده است. اطلاعات تازه را بررسی کنید.'],
  resolved: [409, 'موضوع شروع کار توسط پشتیبانی بررسی شده است.'],
};
function sendStartError(res, code) {
  const [status, message] = START_ERROR_RESPONSES[code] || [400, 'درخواست انجام نشد.'];
  return res.status(status).json({ success: false, message });
}

app.put('/api/orders/:orderId/start', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'WORKER') return sendStartError(res, 'forbidden');
  if (user.status !== 'APPROVED' && user.status !== 'ACTIVE') return sendStartError(res, 'forbidden');
  const result = store.reportStart(req.params.orderId, user, req.body && req.body.acceptanceKey);
  if (result.code !== 'ok' && result.code !== 'duplicate') return sendStartError(res, result.code);
  return res.json({ success: true, order: workerAssignedOrderView(result.order) });
});

app.put('/api/orders/:orderId/start-response', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (user.role !== 'CUSTOMER') return sendStartError(res, 'forbidden');
  const result = store.respondStart(req.params.orderId, user.id, req.body && req.body.answer, req.body && req.body.promptEventId);
  if (result.code === 'stale-prompt') {
    // Only the authenticated owner reaches this result; never expose another customer's order.
    const current = store.getOrder(req.params.orderId);
    return res.status(409).json({
      success: false, code: result.code, message: START_ERROR_RESPONSES[result.code][1],
      ...(current && current.customerId === user.id ? { order: customerOrderView(current) } : {}),
    });
  }
  if (result.code !== 'ok' && result.code !== 'duplicate') return sendStartError(res, result.code);
  return res.json({ success: true, order: customerOrderView(result.order) });
});

const CUSTOMER_CANCELLABLE_STATUSES = ['PENDING', 'ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'IN_PROGRESS'];

app.put('/api/orders/:orderId/cancel', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری صاحب سفارش می‌تواند آن را لغو کند.' });
  }
  const { orderId } = req.params;
  const { userId, reason } = req.body || {};
  if (userId && userId !== authUser.id) {
    return res.status(403).json({ success: false, message: 'لغو سفارش کاربر دیگر مجاز نیست.' });
  }
  const trimmedUserId = authUser.id;
  const cancelReason = typeof reason === 'string' && reason.trim() ? reason.trim() : 'لغو توسط کاربر';
  store.finalizeDueCancelRequests();
  const cancelled = store.tryCancelOrder(orderId, trimmedUserId, CUSTOMER_CANCELLABLE_STATUSES, cancelReason, {
    confirmQuote: req.body && req.body.confirmQuote,
  });
  if (cancelled.code === 'missing') return res.status(404).json({ success: false, message: 'سفارش یافت نشد.' });
  if (cancelled.code === 'forbidden') {
    return res.status(403).json({ success: false, message: 'فقط صاحب سفارش می‌تواند آن را لغو کند.' });
  }
  if (cancelled.code === 'bad-status') {
    return res.status(400).json({ success: false, message: 'این سفارش در وضعیتی نیست که قابل لغو باشد.' });
  }
  if (cancelled.code === 'needs-confirmation') {
    return res.status(409).json({
      success: false,
      needsConfirmation: true,
      message: cancelled.message,
      quote: cancelled.quote,
    });
  }
  res.json({ success: true, order: customerOrderView(cancelled.order) });
});

app.put('/api/orders/:orderId/rate', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'فقط مشتری صاحب سفارش می‌تواند امتیاز بدهد.' });
  }
  const rating = Number(req.body && req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ success: false, message: 'امتیاز باید عدد صحیح بین ۱ تا ۵ باشد.' });
  }
  const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 400) : '';
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.slice(0, 8).map(t => String(t).slice(0, 40))
    : [];
  const existing = store.getOrder(req.params.orderId);
  const rated = store.createRating(req.params.orderId, authUser.id, {
    customerRating: rating,
    customerComment: comment,
    customerTags: tags,
    cleanerId: existing && existing.cleanerId,
    ratedAt: new Date().toISOString()
  });
  if (rated.code === 'missing') return res.status(404).json({ success: false, message: 'سفارش یافت نشد.' });
  if (rated.code === 'forbidden') {
    return res.status(403).json({ success: false, message: 'امتیازدهی به سفارش دیگران مجاز نیست.' });
  }
  if (rated.code === 'bad-status') {
    return res.status(400).json({ success: false, message: 'فقط سفارش تکمیل‌شده قابل امتیازدهی است.' });
  }
  if (rated.code === 'no-cleaner') {
    return res.status(400).json({ success: false, message: 'برای این سفارش متخصص ثبت نشده است.' });
  }
  if (rated.code === 'duplicate') {
    return res.status(400).json({ success: false, message: 'برای این سفارش قبلاً امتیاز ثبت شده است.' });
  }
  res.json({ success: true, order: customerOrderView(rated.order) });
});

// ------------------- API اختصاصی پنل مدیریت (ADMIN API) -------------------
const adminSessions = new Map();

function requireAdmin(req, res, next) {
  const token = bearerToken(req);
  const session = token ? adminSessions.get(token) : null;
  if (!session || session.expires < Date.now()) {
    if (token && adminSessions.has(token)) adminSessions.delete(token);
    return res.status(401).json({ success: false, message: 'دسترسی مدیر لازم است.' });
  }
  if (!session.auditId) session.auditId = crypto.randomUUID();
  res.locals.adminAuditActor = 'deployment-admin:' + session.auditId;
  next();
}

app.post('/api/admin/login', (req, res) => {
  if (!adminPassword) {
    return res.status(503).json({
      success: false,
      message: 'ورود مدیر پیکربندی نشده است. متغیر PAKSHO_ADMIN_PASSWORD را تنظیم کنید.'
    });
  }
  const key = clientKey(req);
  const rate = checkAdminLoginRate(key);
  if (!rate.ok) {
    return res.status(429).json({
      success: false,
      message: `تلاش بیش از حد. ${rate.waitSec} ثانیه صبر کنید.`
    });
  }
  const password = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  if (!password || !sameSecret(password, adminPassword)) {
    recordAdminLoginFailure(key, rate.entry);
    return res.status(401).json({ success: false, message: 'رمز مدیر نادرست است.' });
  }
  adminLoginAttempts.delete(key);
  const token = crypto.randomBytes(24).toString('hex');
  adminSessions.set(token, { expires: Date.now() + ADMIN_SESSION_MS, auditId: crypto.randomUUID() });
  res.json({ success: true, token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = bearerToken(req);
  if (token) adminSessions.delete(token);
  res.json({ success: true });
});

let adminRecovery = null;

function adminRecoveryPhone() {
  return kavenegarSms.normalizeIranMobile(process.env.PAKSHO_ADMIN_RECOVERY_PHONE);
}

app.post('/api/admin/recover/send', async (req, res) => {
  const phone = adminRecoveryPhone();
  if (!adminPassword || !phone) {
    return res.status(503).json({ success: false, message: 'بازیابی رمز مدیر روی این سرور آماده نیست.' });
  }
  const key = 'recover:' + clientKey(req);
  const rate = checkAdminLoginRate(key);
  if (!rate.ok) {
    return res.status(429).json({ success: false, message: `تلاش بیش از حد. ${rate.waitSec} ثانیه صبر کنید.` });
  }
  const now = Date.now();
  if (adminRecovery && now - adminRecovery.lastSent < OTP_RESEND_MS) {
    const waitSec = Math.ceil((OTP_RESEND_MS - (now - adminRecovery.lastSent)) / 1000);
    return res.status(429).json({ success: false, message: `لطفاً ${waitSec} ثانیه دیگر دوباره بخواهید.` });
  }
  if (adminRecovery && adminRecovery.windowStart && now - adminRecovery.windowStart < 60 * 60 * 1000 && adminRecovery.sends >= 8) {
    return res.status(429).json({ success: false, message: 'تعداد درخواست کد بیش از حد مجاز است. یک ساعت دیگر تلاش کنید.' });
  }
  const fake = kavenegarSms.useFakeSms();
  if (!fake && !kavenegarSms.smsConfigured()) {
    return res.status(503).json({ success: false, message: 'فرستادن کد بازیابی ممکن نیست.' });
  }
  const code = generateOtpCode();
  let delivery = { ok: true };
  if (fake) {
    try {
      delivery = { ok: kavenegarSms.writeFakeSmsOutbox(phone, code) };
    } catch {
      delivery = { ok: false };
    }
  } else {
    delivery = await kavenegarSms.sendOtp(phone, code);
  }
  if (!delivery.ok) {
    return res.status(503).json({ success: false, message: 'کد بازیابی فرستاده نشد.' });
  }
  const windowStart = adminRecovery && adminRecovery.windowStart && now - adminRecovery.windowStart < 60 * 60 * 1000
    ? adminRecovery.windowStart
    : now;
  const sends = windowStart === (adminRecovery && adminRecovery.windowStart) ? adminRecovery.sends + 1 : 1;
  adminRecovery = {
    hash: crypto.createHash('sha256').update(code).digest('hex'),
    expires: now + OTP_TTL_MS,
    attempts: 0,
    lastSent: now,
    windowStart,
    sends,
  };
  res.json({ success: true, message: 'کد بازیابی به گوشی مدیر فرستاده شد.' });
});

app.post('/api/admin/recover/confirm', (req, res) => {
  const phone = adminRecoveryPhone();
  if (!adminPassword || !phone) {
    return res.status(503).json({ success: false, message: 'بازیابی رمز مدیر روی این سرور آماده نیست.' });
  }
  const code = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : '';
  const password = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  const again = req.body && typeof req.body.again === 'string' ? req.body.again : '';
  const now = Date.now();
  if (!adminRecovery || adminRecovery.expires < now) {
    adminRecovery = null;
    return res.status(401).json({ success: false, message: 'کد بازیابی نیست یا تمام شده. دوباره بخواهید.' });
  }
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  if (!/^\d{4}$/.test(code) || !sameSecret(codeHash, adminRecovery.hash)) {
    adminRecovery.attempts += 1;
    if (adminRecovery.attempts >= OTP_MAX_ATTEMPTS) adminRecovery = null;
    return res.status(401).json({ success: false, message: 'کد بازیابی نادرست است.' });
  }
  if (password.length < 12 || password.length > 128 || /[\r\n]/.test(password)) {
    return res.status(400).json({ success: false, message: 'رمز تازه باید دست‌کم ۱۲ نویسه باشد و خط تازه نداشته باشد.' });
  }
  if (password !== again) {
    return res.status(400).json({ success: false, message: 'تکرار رمز با رمز تازه یکی نیست.' });
  }
  if (sameSecret(password, adminPassword)) {
    return res.status(400).json({ success: false, message: 'رمز تازه باید با رمز فعلی فرق داشته باشد.' });
  }
  try {
    writeAdminPassword(password);
  } catch (err) {
    console.error('[Paksho] ذخیرهٔ رمز تازهٔ مدیر ناموفق بود.');
    return res.status(500).json({ success: false, message: 'رمز تازه ذخیره نشد. رمز قبلی هنوز کار می‌کند.' });
  }
  adminSessions.clear();
  adminRecovery = null;
  res.json({ success: true, message: 'رمز مدیر عوض شد.' });
});

app.get('/api/support/messages', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  res.json({ success: true, messages: store.listSupportMessages(authUser.id) });
});

app.post('/api/support/messages', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 120) : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 2000) : '';
  if (!subject || !body) {
    return res.status(400).json({ success: false, message: 'موضوع و متن پیام الزامی است.' });
  }
  const message = store.addSupportMessage(authUser.id, authUser.role, subject, body);
  res.status(201).json({ success: true, message });
});

app.get('/api/notifications', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  const notifications = store.listNotifications(authUser.id);
  res.json({
    success: true,
    notifications,
    unreadCount: notifications.filter((item) => !item.readAt).length,
  });
});

app.post('/api/notifications/:id/read', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (!store.markNotificationRead(req.params.id, authUser.id)) {
    return res.status(404).json({ success: false, message: 'اعلان یافت نشد.' });
  }
  res.json({ success: true });
});

app.get('/api/wallet', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'کیف پول فقط برای مشتری است.' });
  }
  const wallet = store.walletFor(authUser.id);
  res.json({
    success: true,
    balance: wallet.balance,
    transactions: wallet.transactions,
    topUpAvailable: false,
    message: 'شارژ کیف پول به درگاه پرداخت وصل نیست.',
  });
});

app.post('/api/wallet/topup', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  res.status(501).json({
    success: false,
    message: 'درگاه پرداخت وصل نیست. موجودی کیف پول تغییر نکرد.',
  });
});

app.get('/api/loyalty', (req, res) => {
  const authUser = requireUser(req, res);
  if (!authUser) return;
  if (authUser.role !== 'CUSTOMER') {
    return res.status(403).json({ success: false, message: 'باشگاه مشتریان فقط برای مشتری است.' });
  }
  res.json({ success: true, loyalty: store.loyaltyFor(authUser.id) });
});

registerCompletionRoutes(app, {store,requireUser,requireAdmin,customerView:customerOrderView,workerView:workerAssignedOrderView});
registerCustomerTrialPayments(app, {store,requireUser});
registerCommissionRoutes(app, { policy: store.commissionPolicy, requireUser, requireAdmin });
app.get('/api/admin/offer-policy', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, policy: store.offerPolicy.read() });
});
app.get('/api/admin/feature-switches', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, ...store.featureSwitches.snapshot() });
});
// کدهای تخفیف: مدیر می‌سازد و غیرفعال می‌کند. تاریخ انقضا و سقف استفاده اختیاری‌اند.
app.get('/api/admin/discount-codes', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, codes: store.discountCodes.list() });
});

app.post('/api/admin/discount-codes', requireAdmin, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = store.discountCodes.create({
    code: body.code,
    percent: body.percent,
    expiresAt: body.expiresAt,
    maxUses: body.maxUses,
  });
  if (result.code === 'exists') return res.status(409).json({ success: false, code: 'EXISTS', message: 'این کد تخفیف قبلاً ساخته شده است.' });
  if (result.code !== 'ok') return res.status(400).json({ success: false, code: 'INPUT_INVALID', message: 'اطلاعات کد تخفیف معتبر نیست.' });
  return res.status(201).json({ success: true, code: result.view });
});

app.put('/api/admin/discount-codes/:code/active', requireAdmin, (req, res) => {
  const active = req.body?.active === true;
  if (typeof req.body?.active !== 'boolean') return res.status(400).json({ success: false, code: 'INPUT_INVALID', message: 'وضعیت کد باید درست یا نادرست باشد.' });
  const result = store.discountCodes.setActive(req.params.code, active);
  if (result.code !== 'ok') return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'کد تخفیف پیدا نشد.' });
  return res.json({ success: true, code: result.view });
});

app.put('/api/admin/feature-switches', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.scope === 'WORKER') {
    const target = typeof body.workerId === 'string' ? store.getUser(body.workerId) : null;
    if (!target || target.role !== 'WORKER') return res.status(404).json({ success: false, message: 'متخصص یافت نشد.' });
  }
  const result = store.featureSwitches.set({
    scope: body.scope, workerId: body.workerId, feature: body.feature, enabled: body.enabled, actor: res.locals.adminAuditActor,
  });
  if (result.code !== 'ok') return res.status(400).json({ success: false, message: 'درخواست کلید قابلیت معتبر نیست.' });
  res.json({ success: true, ...store.featureSwitches.snapshot(), workerFeatures: body.scope === 'WORKER' ? store.featureSwitches.forWorker(body.workerId) : undefined });
});
// وضعیت کلیدهای سایت برای سایت مشتری (بدون ورود). فقط یک بیت: آیا افزودنی/پاک‌کننده/کد تخفیف فعال است.
app.get('/api/site/features', (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({
    success: true,
    siteExtras: store.featureSwitches.isGlobalEnabled('site_extras'),
    detergentPackage: store.featureSwitches.isGlobalEnabled('detergent_package'),
  });
});

app.get('/api/booking-map', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, map: bookingMapConfig() });
});

app.post('/api/booking-map/reverse', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const customer = requireUser(req, res);
  if (!customer) return;
  if (customer.role !== 'CUSTOMER') return res.status(403).json({ success: false });
  const point = normalizeOrderLocation(req.body);
  if (!point) return res.status(400).json({ success: false });
  // Only local, licensed data; no coordinate logging, persistence or outgoing request.
  return res.json({ success: true, suggestion: reverseBookingAddress(point) });
});

app.get('/api/booking-map/tiles/:z/:x/:tile', async (req, res) => {
  const tile = await readLocalBookingMapTile(req.params);
  if (!tile) return res.status(404).set('Cache-Control', 'no-store').end();
  res.set('Cache-Control', 'private, max-age=86400');
  res.set('X-Content-Type-Options', 'nosniff');
  return res.type('png').send(tile);
});

app.get('/api/services/enabled', (req, res) => {
  res.set('Cache-Control', 'no-store');
  // خدمت صلاحیتی: برای مشتری وقتی هیچ متخصص تأییدشده ندارد پنهان است؛ برای متخصصِ بدون صلاحیت همیشه پنهان است.
  const viewer = authUserFromRequest(req);
  const hidden = new Set(store.serviceSwitches.disabledIds());
  // مشتری: خدمت صلاحیتی همیشه در فهرست دیده می‌شود؛ اگر متخصص آماده نباشد، «آماده نیست» برمی‌گردد و سفارش بسته می‌ماند.
  const unavailable = new Set();
  for (const serviceId of Object.keys(QUALIFIED_SERVICES)) {
    if (viewer && viewer.role === 'WORKER') {
      if (!workerQualifiedFor(serviceId, viewer)) hidden.add(serviceId);
    } else if (!hasQualifiedWorker(serviceId)) {
      unavailable.add(serviceId);
    }
  }
  const detergentEnabled = store.featureSwitches.isGlobalEnabled('detergent_package');
  res.json({
    success: true,
    disabledServiceIds: [...hidden],
    unavailableServiceIds: [...unavailable],
    pricingRules: currentPricingRules().map(({ staircaseKey, ...rule }) => staircaseKey
      ? { ...rule, detergentBookable: true, staircaseRates: store.staircaseTariffs.read(staircaseKey) }
      : { ...rule, detergentBookable: detergentEnabled && rule.detergentAvailable }),
  });
});
app.get('/api/admin/service-switches', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, ...store.serviceSwitches.snapshot() });
});
app.put('/api/admin/service-switches', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = store.serviceSwitches.set({ serviceId: body.serviceId, enabled: body.enabled, actor: res.locals.adminAuditActor });
  if (result.code !== 'ok') return res.status(400).json({ success: false, message: 'درخواست روشن/خاموش‌کردن خدمت معتبر نیست.' });
  res.json({ success: true, ...store.serviceSwitches.snapshot() });
});
app.get('/api/admin/offer-report', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const rows = buildOfferReport({
    offers: store.workerOffers.listBooked(),
    getOrder: (id) => store.getOrder(id),
    getUser: (id) => store.getUser(id),
    minBps: store.offerPolicy.bounds().minBps,
  });
  res.json({ success: true, rows });
});
app.get('/api/admin/customer-request-policy', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, policy: store.customerRequestPolicy.read() });
});
app.put('/api/admin/customer-request-policy', requireAdmin, (req, res) => {
  const result = store.customerRequestPolicy.publish(req.body);
  if (result.code === 'ok') return res.json({ success: true, policy: result.policy });
  if (result.code === 'conflict') return res.status(409).json({ success: false, code: 'CONFLICT', policy: result.policy, message: 'تنظیم در جای دیگری تغییر کرده است. بازخوانی کنید.' });
  return res.status(400).json({ success: false, code: 'INVALID', message: 'حدود واردشده معتبر نیست؛ حداقل نباید از حداکثر بیشتر باشد.' });
});
app.put('/api/admin/offer-policy', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const result = store.offerPolicy.publish(req.body);
  if (result.code === 'invalid') {
    return res.status(400).json({ success: false, message: 'درصدها باید عدد صحیح از ۱ تا ۳۰۰ باشند و حداقل ≤ حداکثر خاکستری ≤ حداکثر نقره‌ای ≤ حداکثر طلایی؛ نسخه جاری نیز لازم است.' });
  }
  if (result.code === 'conflict') {
    return res.status(409).json({ success: false, message: 'تنظیم قبلاً تغییر کرده است. مقدار جدید را بازخوانی کنید.', policy: result.policy });
  }
  return res.json({ success: true, policy: result.policy });
});
app.put('/api/admin/golden-request', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const result = store.tierPricingPolicy.publishGoldenRequest(req.body);
  if (result.code === 'invalid') {
    return res.status(400).json({ success: false, message: 'درصد درخواست طلایی باید عدد صحیح از ۱ تا ۳۰۰ باشد و مهلت از ۱ تا ۱۴۴۰ دقیقه. نسخهٔ جاری هم لازم است.' });
  }
  if (result.code === 'conflict') {
    return res.status(409).json({ success: false, message: 'تنظیم قبلاً تغییر کرده است. مقدار جدید را بازخوانی کنید.', policy: result.policy });
  }
  return res.json({ success: true, policy: result.policy });
});
app.get('/api/admin/tier-pricing', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, policy: store.tierPricingPolicy.read() });
});
app.put('/api/admin/tier-pricing', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const result = store.tierPricingPolicy.publish(req.body);
  if (result.code === 'invalid') {
    return res.status(400).json({ success: false, message: 'نقره‌ای و طلایی باید عدد صحیح از ۱۰۰ تا ۳۰۰ باشند و نقره‌ای از طلایی بیشتر نباشد. خاکستری همیشه ۱۰۰ است و نسخهٔ جاری لازم است.' });
  }
  if (result.code === 'conflict') {
    return res.status(409).json({ success: false, message: 'تنظیم قبلاً تغییر کرده است. مقدار جدید را بازخوانی کنید.', policy: result.policy });
  }
  return res.json({ success: true, policy: result.policy });
});
registerWorkerWalletRoutes(app, {store,requireUser});
registerPaymentSettingsRoutes(app, { settings: store.paymentSettings, requireAdmin });
registerServiceAreaRoutes(app, { areas: store.serviceAreas, requireAdmin });
registerWorkerServiceAreaRoutes(app, { store, requireUser });
registerWorkerBankRoutes(app, { store, requireUser, requireAdmin });

app.use('/api/admin', requireAdmin);

app.get('/api/admin/worker-compliance/settings', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, data: store.workerCompliance.readAgreementAdmin() });
});

app.put('/api/admin/worker-compliance/settings', (req, res) => {
  const result = store.workerCompliance.saveSettings(req.body || {}, res.locals.adminAuditActor);
  if (result.code === 'stale') return res.status(409).json({ success: false, code: result.code, settings: result.settings });
  if (result.code === 'invalid') return res.status(400).json({ success: false, code: result.code, message: '\u0645\u0628\u0644\u063a\u060c \u0648\u0627\u062d\u062f \u067e\u0648\u0644 \u0648 \u062a\u0623\u06cc\u06cc\u062f \u0645\u0627\u0644\u06a9 \u0628\u0627 \u06cc\u0627\u062f\u062f\u0627\u0634\u062a \u0645\u0639\u062a\u0628\u0631 \u0627\u0644\u0632\u0627\u0645\u06cc \u0627\u0633\u062a.' });
  if (result.code === 'approval-required') return res.status(409).json({ success: false, code: result.code, message: '\u062a\u0623\u06cc\u06cc\u062f \u0628\u0631\u0631\u0633\u06cc \u062d\u0642\u0648\u0642\u06cc، \u062a\u0623\u06cc\u06cc\u062f \u0645\u0627\u0644\u06a9 \u0648 \u06cc\u0627\u062f\u062f\u0627\u0634\u062a \u0645\u0633\u062a\u0646\u062f \u0628\u0631\u0627\u06cc \u0627\u0646\u062a\u0634\u0627\u0631 \u0644\u0627\u0632\u0645 \u0627\u0633\u062a.' });
  if (result.code !== 'ok') return res.status(400).json({ success: false, code: result.code, message: 'مبلغ ضمانت و واحد پول معتبر وارد کنید.' });
  return res.json({ success: true, settings: result.settings });
});

app.get('/api/admin/worker-compliance/agreements', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, data: store.workerCompliance.readAgreementAdmin() });
});

app.get('/api/admin/worker-compliance/agreements/:version', (req, res) => {
  const version = Number(req.params.version);
  const agreement = store.workerCompliance.getAgreementVersion(version);
  if (!agreement) return res.status(404).json({ success: false, message: 'نسخه قرارداد پیدا نشد.' });
  res.set('Cache-Control', 'private, no-store');
  return res.json({ success: true, agreement });
});

app.put('/api/admin/worker-compliance/agreements/draft', (req, res) => {
  const result = store.workerCompliance.saveDraft(req.body || {}, res.locals.adminAuditActor);
  if (result.code === 'stale') return res.status(409).json({ success: false, code: result.code, draft: result.draft || null });
  if (result.code !== 'ok') return res.status(400).json({ success: false, code: result.code, message: 'متن قرارداد باید بین ۵۰۰ تا ۵۰٬۰۰۰ نویسه باشد.' });
  return res.json({ success: true, draft: result.draft });
});

app.post('/api/admin/worker-compliance/agreements/draft/publish', (req, res) => {
  const result = store.workerCompliance.publishDraft(req.body || {}, res.locals.adminAuditActor);
  if (result.code === 'guarantee-amount-required') return res.status(409).json({ success: false, code: result.code, message: 'ابتدا مبلغ ضمانت را در تنظیمات ثبت کنید.' });
  if (result.code === 'stale') return res.status(409).json({ success: false, code: result.code, message: 'پیش‌نویس تغییر کرده است؛ دوباره بارگذاری کنید.' });
  if (result.code !== 'ok') return res.status(400).json({ success: false, code: result.code, message: 'متن قرارداد یا جای‌نگهدارهای آن معتبر نیست.' });
  return res.json({ success: true, current: result.current });
});

app.get('/api/admin/worker-compliance', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const items = store.workerCompliance.listGuarantees().map(item => {
    const user = store.getUser(item.workerId);
    const compliance = store.workerCompliance.workerView(item.workerId);
    return { ...item, workerName: user?.name || 'متخصص بدون نام', workerPhone: user?.phone || '', workerStatus: user?.status || 'UNKNOWN',
      agreementAccepted: compliance.agreementAccepted, agreementVersion: compliance.agreement?.version || null,
      agreementAcceptedAt: compliance.agreement?.acceptedAt || null, eligible: compliance.eligible };
  });
  return res.json({ success: true, items });
});

app.get('/api/admin/workers/:userId/guarantees/:guaranteeId/document', (req, res) => {
  const user = store.getUser(req.params.userId);
  if (!user || user.role !== 'WORKER') return res.status(404).json({ success: false, message: 'متخصص یافت نشد.' });
  const documentId = store.workerCompliance.getGuaranteeDocumentId(user.id, req.params.guaranteeId);
  const document = documentId && workerGuaranteeDocuments.getWorkerDocument(documentId);
  if (!document) return res.status(404).json({ success: false, message: 'تصویر سفته یافت نشد.' });
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(document.mimeType).send(document.data);
});

app.put('/api/admin/workers/:userId/guarantees/:guaranteeId/decision', (req, res) => {
  const user = store.getUser(req.params.userId);
  if (!user || user.role !== 'WORKER') return res.status(404).json({ success: false, message: 'متخصص یافت نشد.' });
  const result = store.workerCompliance.decideGuarantee(user.id, req.params.guaranteeId, req.body || {}, res.locals.adminAuditActor);
  if (result.code === 'missing') return res.status(404).json({ success: false, code: result.code, message: 'درخواست ضمانت پیدا نشد.' });
  if (result.code !== 'ok') {
    const status = result.code === 'invalid' ? 400 : 409;
    return res.status(status).json({ success: false, code: result.code,
      message: result.code === 'official-verification-required'
        ? 'برای تأیید سفته الکترونیکی، بررسی در مرجع رسمی، شناسه بررسی و توضیح مدیر لازم است.'
        : 'این تصمیم با وضعیت فعلی ضمانت سازگار نیست یا اطلاعات تکمیلی لازم است.' });
  }
  return res.json({ success: true, guarantee: result.guarantee, compliance: store.workerCompliance.workerView(user.id) });
});

app.get('/api/admin/otp-review', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, items: listReviewCodes() });
});

app.get('/api/admin/tariff-versions', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const result = readAdminTariff();
  if (!result.ok) {
    const body = { success: false, code: result.code };
    if (result.code === 'TARIFF_NOT_CONFIGURED') {
      const file = process.env.PAKSHO_TARIFF_FILE;
      body.canCreate = typeof file === 'string' && file.trim() !== '';
      body.setup = initialTariffSetup();
    }
    return res.status(409).json(body);
  }
  const { revision, companyId, currencyUnit } = result;
  const versions = result.versions.map(version => {
    const service = version.services[STAIR_SERVICE];
    if (service?.model !== 'fixed') return version;
    const staircaseRates = store.staircaseTariffs.read(service.staircaseKey || store.staircaseTariffs.defaultId);
    return { ...version, services: { ...version.services, [STAIR_SERVICE]: { ...service, staircaseRates, stairLabels } } };
  });
  return res.json({ success: true, revision, companyId, currencyUnit, versions });
});

function sendTariffPublication(res, result) {
  if (result.ok) {
    return res.json({
      success: true,
      revision: result.revision,
      versionId: result.versionId,
      idempotent: result.idempotent === true,
    });
  }
  const status = result.code === 'INPUT_INVALID' ? 400 : 409;
  return res.status(status).json({ success: false, code: result.code });
}

app.post('/api/admin/tariff-setup', (req, res) => {
  const body = req.body || {};
  const currentTariff = readAdminTariff();
  if (!currentTariff.ok && currentTariff.code !== 'TARIFF_NOT_CONFIGURED') {
    return sendTariffPublication(res, currentTariff);
  }
  const baseRate = body.rates?.[STAIR_SERVICE];
  const staircaseKey = Number.isSafeInteger(baseRate) && baseRate > 0
    ? store.staircaseTariffs.save({ ...store.staircaseTariffs.read(store.staircaseTariffs.defaultId), baseRate }) : null;
  return sendTariffPublication(res, establishInitialTariff({
    staircaseKey,
    requestId: body.requestId,
    rates: body.rates,
    actor: res.locals.adminAuditActor,
    now: new Date(),
  }));
});

app.post('/api/admin/tariff-versions', (req, res) => {
  const body = req.body || {};
  const stairs = body.version?.services?.[STAIR_SERVICE];
  if (stairs && typeof stairs === 'object') {
    delete stairs.stairLabels;
    if (stairs.staircaseEnabled === true || (stairs.staircaseKey && stairs.staircaseRates != null)) {
      const currentTariff = readAdminTariff();
      if (!currentTariff.ok) return sendTariffPublication(res, currentTariff);
      if (stairs.model !== 'fixed' || !validStairRates(stairs.staircaseRates)) {
        return sendTariffPublication(res, { ok: false, code: 'INPUT_INVALID' });
      }
      stairs.staircaseKey = store.staircaseTariffs.save(stairs.staircaseRates);
      stairs.rate = stairs.staircaseRates.baseRate;
      if (stairs.surcharges != null && !Array.isArray(stairs.surcharges)) return sendTariffPublication(res, { ok: false, code: 'INPUT_INVALID' });
      stairs.surcharges = (stairs.surcharges || []).filter(item => item?.optionId !== 'detergent');
    } else if (stairs.staircaseKey) {
      // A reference supplied without its settings must already exist in this installation.
      try { store.staircaseTariffs.read(stairs.staircaseKey); }
      catch { return sendTariffPublication(res, { ok: false, code: 'INPUT_INVALID' }); }
    }
    delete stairs.staircaseRates;
    delete stairs.staircaseEnabled;
  }
  return sendTariffPublication(res, registerDraft({
    baseRevision: body.baseRevision,
    requestId: body.requestId,
    version: body.version,
    actor: res.locals.adminAuditActor,
    now: new Date(),
  }));
});

app.post('/api/admin/tariff-versions/:id/publish', (req, res) => {
  const body = req.body || {};
  return sendTariffPublication(res, publishVersion({
    versionId: req.params.id,
    baseRevision: body.baseRevision,
    requestId: body.requestId,
    validFrom: body.validFrom,
    validTo: body.validTo == null ? null : body.validTo,
    supersede: body.supersede == null ? null : body.supersede,
    actor: res.locals.adminAuditActor,
    now: new Date(),
  }));
});

// Read-only audit and command context, restricted to the existing authenticated admin role.
app.get('/api/admin/orders/:orderId/start-events', (req, res) => {
  const order = store.getOrder(req.params.orderId);
  if (!order) return sendStartError(res, 'missing');
  return res.json({ success: true, orderId: order.id, startDecisionContext: store.startDecisionContext(order),
    events: store.listOrderEvents(order.id) });
});

// تصمیم مدیر تنها بعد از میان‌افزار احراز هویت مدیریتی در دسترس است.
app.put('/api/admin/orders/:orderId/start-decision', (req, res) => {
  const result = store.adminStartDecision(req.params.orderId, req.body && req.body.started, {
    requestId: req.body && req.body.requestId,
    acceptanceKey: req.body && req.body.acceptanceKey,
    expectedDecisionEventId: req.body && req.body.expectedDecisionEventId,
  });
  if (result.code === 'stale-decision') {
    return res.status(409).json({ success: false, code: result.code, message: START_ERROR_RESPONSES[result.code][1],
      startDecisionContext: store.startDecisionContext(store.getOrder(req.params.orderId)) });
  }
  if (result.code !== 'ok' && result.code !== 'duplicate') return sendStartError(res, result.code);
  return res.json({ success: true, duplicate: result.code === 'duplicate', order: result.order,
    startDecisionContext: store.startDecisionContext(result.order) });
});

app.get('/api/admin/support/messages', (req, res) => {
  res.json({ success: true, messages: store.listAllSupportMessages() });
});

app.get('/api/admin/stats', (req, res) => {
  const users = store.listUsers();
  const orders = store.listOrders();
  const customers = users.filter(u => u.role === 'CUSTOMER');
  const workers = users.filter(u => u.role === 'WORKER');
  const pendingWorkers = workers.filter(u => u.status === 'PENDING_VERIFICATION');
  const completedOrders = orders.filter(o => o.status === 'COMPLETED');
  const totalRevenue = completedOrders.reduce((sum, o) => sum + (o.price || 0), 0);
  // واحد پول هر سفارش همان است که هنگام ثبت از تعرفه آمده؛ سفارش‌های قدیمی بدون آن «تومان» حساب می‌شوند.
  const revenueByUnit = {};
  for (const o of completedOrders) {
    const unit = (o.pricing && typeof o.pricing.currencyUnit === 'string' && o.pricing.currencyUnit.trim()) || 'تومان';
    revenueByUnit[unit] = (revenueByUnit[unit] || 0) + (o.price || 0);
  }
  const revenueUnits = Object.keys(revenueByUnit);

  res.json({
    success: true,
    stats: {
      totalCustomers: customers.length,
      totalWorkers: workers.length,
      pendingWorkersCount: pendingWorkers.length,
      totalOrders: orders.length,
      pendingOrdersCount: orders.filter(o => o.status === 'PENDING').length,
      acceptedOrdersCount: orders.filter(o => o.status === 'ACCEPTED').length,
      completedOrdersCount: completedOrders.length,
      totalRevenue,
      revenueByUnit,
      revenueUnit: revenueUnits.length === 1 ? revenueUnits[0] : (revenueUnits.length === 0 ? 'تومان' : null)
    }
  });
});

app.get('/api/admin/users', (req, res) => {
  const { role } = req.query;
  const result = store.listUsers(typeof role === 'string' && role ? role : undefined);
  res.json({
    success: true,
    users: result.map((user) => {
      const view = adminUserView(user);
      return view && user.role === 'WORKER' ? { ...view, features: store.featureSwitches.forWorker(user.id) } : view;
    }),
  });
});

app.put('/api/admin/users/:userId/status', (req, res) => {
  const { userId } = req.params;
  const status = req.body && req.body.status;
  if (!ADMIN_USER_STATUSES.includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'وضعیت کاربر معتبر نیست.',
      allowed: ADMIN_USER_STATUSES
    });
  }

  const existing = store.getUser(userId);
  if (!existing) return res.status(404).json({ success: false, message: 'کاربر یافت نشد.' });
  if (existing.role === 'WORKER' && ['APPROVED', 'ACTIVE'].includes(status)
    && !['APPROVED', 'ACTIVE'].includes(existing.status)
    && !workerIdentity.approvedDocuments(existing.workerIdentityDocuments, workerDocuments)) {
    return res.status(409).json({ success: false, message: 'فعال‌سازی متخصص فقط پس از تأیید هر سه مدرک امکان‌پذیر است.' });
  }
  existing.status = status;
  const user = store.updateUser(existing);
  if (user.role === 'WORKER' && ['APPROVED', 'ACTIVE'].includes(user.status)) {
    store.workerCompliance.enrollWorker(user.id, res.locals.adminAuditActor);
  }

  res.json({ success: true, user: adminUserView(user), message: `وضعیت کاربر به «${USER_STATUS_LABELS[status] || 'جدید'}» تغییر یافت.` });
});

app.get('/api/admin/workers/:userId/document', (req, res) => {
  const user = store.getUser(req.params.userId);
  if (!user || user.role !== 'WORKER') {
    return res.status(404).json({ success: false, message: 'متخصص یافت نشد.' });
  }
  const document = workerDocuments.getWorkerDocument(user.idDoc);
  if (!document) {
    return res.status(404).json({ success: false, message: 'مدرک هویتی یافت نشد.' });
  }
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(document.mimeType);
  res.send(document.data);
});

app.delete('/api/admin/workers/:userId/document', (req, res) => {
  const user = store.getUser(req.params.userId);
  if (!user || user.role !== 'WORKER') {
    return res.status(404).json({ success: false, message: 'متخصص یافت نشد.' });
  }
  if (Object.keys(user.workerIdentityDocuments || {}).length) {
    return res.status(409).json({ success: false, message: 'مدرک دارای نوع مشخص است؛ از مسیر همان مدرک استفاده کنید.' });
  }
  const previous = rememberDocument(user);
  if (!previous.idDoc) {
    return res.status(404).json({ success: false, message: 'مدرک هویتی برای این متخصص ثبت نشده است.' });
  }
  const existing = workerDocuments.getWorkerDocument(previous.idDoc);
  try {
    store.transaction(() => {
      const current = store.getUser(user.id);
      current.idDoc = '';
      return store.updateUser(current);
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'حذف مدرک هویتی ممکن نشد.' });
  }
  if (!existing) {
    return res.status(404).json({ success: false, message: 'مدرک هویتی یافت نشد.' });
  }
  try {
    workerDocuments.deleteWorkerDocument(previous.idDoc);
  } catch (error) {
    try {
      store.transaction(() => {
        const current = store.getUser(user.id);
        current.idDoc = previous.idDoc;
        store.updateUser(current);
      });
    } catch (restoreError) {
      // شناسه مدرک اگر برنگردد، فایل خصوصی همچنان بدون URL عمومی است.
    }
    return res.status(500).json({ success: false, message: 'حذف مدرک هویتی ممکن نشد.' });
  }
  res.json({ success: true, message: 'مدرک هویتی حذف شد.' });
});

// These routes are covered by the existing /api/admin authorization middleware.
app.get('/api/admin/workers/:userId/documents/:kind', (req, res) => {
  const user = store.getUser(req.params.userId);
  const kind = req.params.kind;
  if (!user || user.role !== 'WORKER' || !workerIdentity.KINDS.includes(kind)) {
    return res.status(404).json({ success: false, message: 'مدرک یافت نشد.' });
  }
  const entry = workerIdentity.normalizedDocuments(user.workerIdentityDocuments)[kind];
  const document = entry && workerDocuments.getWorkerDocument(entry.documentId);
  if (!document) return res.status(404).json({ success: false, message: 'مدرک یافت نشد.' });
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(document.mimeType);
  res.send(document.data);
});

app.put('/api/admin/workers/:userId/documents/:kind/review', (req, res) => {
  const user = store.getUser(req.params.userId);
  const kind = req.params.kind;
  const { review, expectedRevision } = req.body || {};
  if (!user || user.role !== 'WORKER' || !workerIdentity.KINDS.includes(kind)) {
    return res.status(404).json({ success: false, message: 'مدرک یافت نشد.' });
  }
  if (!['APPROVED', 'REJECTED'].includes(review)) {
    return res.status(400).json({ success: false, message: 'وضعیت بررسی مدرک معتبر نیست.' });
  }
  if (!['PENDING_VERIFICATION', 'REJECTED'].includes(user.status)) {
    return res.status(409).json({ success: false, message: 'این متخصص در مرحله بررسی مدارک نیست.' });
  }
  const docs = workerIdentity.normalizedDocuments(user.workerIdentityDocuments);
  const previousDocs = { ...docs };
  const entry = docs[kind];
  if (!entry || !workerDocuments.hasWorkerDocument(entry.documentId)) {
    return res.status(404).json({ success: false, message: 'فایل مدرک یافت نشد.' });
  }
  if (workerIdentity.revision(entry) !== expectedRevision) {
    return res.status(409).json({ success: false, message: 'مدرک یا وضعیت آن تغییر کرده است. دوباره بارگذاری کنید.' });
  }
  docs[kind] = { ...entry, review };
  user.workerIdentityDocuments = docs;
  user.status = workerIdentity.submissionStatus(user.status, docs, [kind], previousDocs);

  const saved = store.updateUser(user);
  res.set('Cache-Control', 'private, no-store');
  res.json({ success: true, user: adminUserView(saved) });
});

app.delete('/api/admin/workers/:userId/documents/:kind', (req, res) => {
  const user = store.getUser(req.params.userId);
  const kind = req.params.kind;
  if (!user || user.role !== 'WORKER' || !workerIdentity.KINDS.includes(kind)) {
    return res.status(404).json({ success: false, message: 'مدرک یافت نشد.' });
  }
  if (['APPROVED', 'ACTIVE'].includes(user.status)) {
    return res.status(409).json({ success: false, message: 'حذف مدرک متخصص فعال مجاز نیست.' });
  }
  const docs = workerIdentity.normalizedDocuments(user.workerIdentityDocuments);
  const entry = docs[kind];
  if (!entry) return res.status(404).json({ success: false, message: 'مدرک یافت نشد.' });
  if (workerIdentity.revision(entry) !== (req.body || {}).expectedRevision) {
    return res.status(409).json({ success: false, message: 'مدرک تغییر کرده است. دوباره بارگذاری کنید.' });
  }
  const previous = { ...docs };
  const oldId = user.idDoc;
  const oldStatus = user.status;
  delete docs[kind];
  user.workerIdentityDocuments = docs;
  if (kind === 'nationalId') user.idDoc = '';
  if (user.status === 'PENDING_VERIFICATION') user.status = 'REJECTED';
  try {
    store.updateUser(user);
  } catch {
    return res.status(500).json({ success: false, message: 'حذف مدرک ممکن نشد.' });
  }
  try {
    workerDocuments.deleteWorkerDocument(entry.documentId);
  } catch {
    try {
      user.workerIdentityDocuments = previous;
      user.idDoc = oldId;
      user.status = oldStatus;
      store.updateUser(user);
    } catch { /* The unreferenced file remains private. */ }
    return res.status(500).json({ success: false, message: 'حذف مدرک ممکن نشد.' });
  }
  res.json({ success: true, message: 'مدرک حذف شد.' });
});

app.put('/api/admin/approve-worker/:userId', (req, res) => {
  const { userId } = req.params;
  const existing = store.getUser(userId);
  if (!existing) return res.status(404).json({ success: false, message: 'کاربر یافت نشد.' });
  if (existing.role !== 'WORKER') {
    return res.status(400).json({ success: false, message: 'این کاربر متخصص نیست.' });
  }
  if (existing.status !== 'PENDING_VERIFICATION') {
    return res.status(400).json({
      success: false,
      message: 'فقط متخصص با وضعیت «در انتظار بررسی مدارک» قابل تایید است.',
      status: existing.status
    });
  }

  if (!workerIdentity.approvedDocuments(existing.workerIdentityDocuments, workerDocuments)) {
    return res.status(409).json({ success: false, message: 'فعال‌سازی متخصص فقط پس از تأیید هر سه مدرک امکان‌پذیر است.' });
  }
  existing.status = 'APPROVED';
  const user = store.updateUser(existing);
  store.workerCompliance.enrollWorker(user.id, res.locals.adminAuditActor);

  res.json({ success: true, user: adminUserView(user), message: 'مدارک هویتی متخصص تأیید شد؛ تکمیل قرارداد و ضمانت برای دریافت سفارش لازم است.' });
});

app.get('/api/admin/orders', (req, res) => {
  res.set('Cache-Control', 'no-store');
  store.finalizeDueCancelRequests();
  store.expireDueDirectRequests();
  res.json({ success: true, orders: store.listOrders().map(order => {
    const orderLocation = store.orderLocationFor(order.id);
    return {...order, ...(orderLocation ? { orderLocation } : {}), ...orderScheduleDate(order),completion:store.completionFor(order)};
  }) });
});

// قوانین امتیاز فقط از مسیر مدیر و فقط با نسخه جدید ثبت می‌شوند (D-04). ویرایش و حذف وجود ندارد.
app.get('/api/admin/point-rules', (req, res) => {
  res.json({
    success: true,
    rules: store.listPointRules(),
    effectiveWorkerTier: store.effectiveTierRule('tiers.worker'),
    effectiveEarn: store.effectiveEarnRule(),
  });
});

app.post('/api/admin/point-rules', (req, res) => {
  const body = req.body || {};
  const published = store.publishRule({
    ruleKey: body.ruleKey,
    value: body.value,
    active: body.active,
    actor: 'admin',
  });
  if (published.code !== 'ok') {
    return res.status(400).json({ success: false, message: 'قانون امتیاز معتبر نیست.' });
  }
  res.json({ success: true, rule: published.rule });
});

app.put('/api/admin/orders/:orderId', (req, res) => {
  const { orderId } = req.params;
  const { status, cleanerId, cancelFault } = req.body || {};
  if (status === 'COMPLETED') return res.status(409).json({success:false,code:'COMPLETION_DECISION_REQUIRED',message:'اتمام سفارش فقط از مسیر تأیید پایان کار انجام می‌شود.'});
  const closed = store.getOrder(orderId);
  if (closed?.status === 'COMPLETED') return res.status(409).json({success:false,message:'سفارش تمام‌شده قابل بازگشایی نیست.'});
  store.finalizeDueCancelRequests();

  const updated = store.transaction(() => {
    const order = store.getOrder(orderId);
    if (!order) return { code: 'missing' };
    if (order.status === 'CANCEL_REQUESTED') {
      if (cleanerId && cleanerId !== order.cleanerId) return { code: 'worker-change-on-close' };
      if (status && status !== 'CANCELLED') return { code: 'cancel-request-locked' };
      if (cancelFault != null) {
        const faulted = store.setCancelFault(order.id, cancelFault, 'CANCEL_REQUESTED');
        if (faulted.code === 'invalid') return { code: 'bad-fault' };
        if (faulted.code !== 'ok') return faulted;
      }
      if (status === 'CANCELLED') return store.finalizeCancelRequest(order.id, { actor: 'admin' });
      return { code: 'ok', order: store.getOrder(order.id) };
    }
    if (order.status === 'CANCELLED' && cancelFault != null && (!status || status === 'CANCELLED') && !cleanerId) {
      return store.relaxCancelFault(order.id, cancelFault);
    }
    const previousStatus = order.status;
    // سفارش PENDING متخصص ندارد؛ اطلاعات متخصص باقی‌مانده روی یک ردیف PENDING قدیمی نادیده گرفته می‌شود
    // تا هیچ تغییر وضعیتی سفارش را بی‌صدا با آن متخصص فعال یا بسته نکند.
    if (previousStatus === 'PENDING') {
      order.cleanerId = null;
      order.cleanerName = null;
      order.cleanerAvatar = null;
      order.cleanerPhone = null;
    }
    const previousCleanerId = order.cleanerId;
    if (cleanerId) {
      const cleaner = store.getUser(cleanerId);
      const cleanerProblem = adminWorkerProblem(cleaner);
      if (cleanerProblem) return { code: cleanerProblem };
      order.cleanerId = cleanerId;
      order.cleanerName = cleaner.name;
      order.cleanerAvatar = cleaner.avatar;
      order.cleanerPhone = cleaner.phone || '';
      if (!status || status === 'ACCEPTED') order.status = 'ACCEPTED';
    }
    if (status) {
      if (!ADMIN_ORDER_STATUSES.includes(status)) return { code: 'bad-status' };
      order.status = status;
      if (status === 'COMPLETED' && !order.completedAt) {
        order.completedAt = new Date().toISOString();
      }
      // لغو توسط مدیر هم زمان و انجام‌دهنده لغو را ثبت می‌کند.
      if (status === 'CANCELLED' && previousStatus !== 'CANCELLED') {
        order.cancelledAt = new Date().toISOString();
        order.cancelledBy = 'admin';
      }
    }
    // سفارشی که هنوز پذیرفته نشده مستقیم تکمیل‌شده ثبت نمی‌شود (D-50).
    if (previousStatus === 'PENDING' && order.status === 'COMPLETED') return { code: 'not-accepted' };
    // ورود از وضعیت غیرفعال به وضعیت فعال، یا اختصاص متخصص دیگر به سفارش فعال، پذیرش است و
    // فقط از تابع واحد recordAcceptance (D-50) می‌گذرد. پذیرش بدون متخصص مجاز نیست.
    // جابه‌جایی بین وضعیت‌های فعال با همان متخصص پذیرش جدید نیست.
    const wasActive = WORKER_ACTIVE_ORDER_STATUSES.includes(previousStatus);
    const isActive = WORKER_ACTIVE_ORDER_STATUSES.includes(order.status);
    const workerChanged = Boolean(cleanerId) && cleanerId !== previousCleanerId;
    // تکمیل یا لغو پذیرش نیست؛ پس تعویض متخصص در همان درخواست مجاز نیست تا متخصصی بدون پذیرش ثبت نشود.
    // مدیر اول متخصص جدید را با پذیرش معتبر اختصاص می‌دهد و بعد سفارش را تکمیل یا لغو می‌کند.
    if (workerChanged && (order.status === 'COMPLETED' || order.status === 'CANCELLED')) {
      return { code: 'worker-change-on-close' };
    }
    // ثبت سفارش لغوشده به‌عنوان انجام‌شده تا تصمیم نهایی (بخش ۱۰ سند) مجاز نیست.
    if (previousStatus === 'CANCELLED' && order.status === 'COMPLETED') return { code: 'cancelled-to-completed' };
    const isAcceptance = isActive && (!wasActive || workerChanged);
    // سفارش PENDING متخصص ندارد: هر ذخیره در PENDING پذیرش و متخصص را در همین تراکنش پاک می‌کند
    // (تاریخچه در order_events می‌ماند).
    const savesAsPending = order.status === 'PENDING';
    if (isAcceptance && !order.cleanerId) return { code: 'needs-worker' };
    // متخصص فعلی سفارش، نه فقط متخصص فرستاده‌شده، داخل همین تراکنش دوباره بررسی می‌شود تا
    // سفارش با متخصص حذف‌شده، تأییدنشده یا مسدود فعال نشود.
    if (isAcceptance) {
      const workerProblem = adminWorkerProblem(store.getUser(order.cleanerId));
      if (workerProblem) return { code: workerProblem };
      if (!store.workerWallet.read(order.cleanerId).canAcceptNewOrders) return { code: 'wallet-debt' };
      if (!workerMeetsRequestedTier(workerTierKey(order.cleanerId), order.requestedWorkerTier)) return { code: 'not-qualified' };
      if (order.directRequestWorkerId && order.cleanerId !== order.directRequestWorkerId) return { code: 'not-target' };
    }
    if (savesAsPending) {
      // سفارش PENDING متخصص ندارد: فیلدهای متخصص و acceptedAt از شیء حافظه هم پاک می‌شوند
      // تا دیتابیس و حافظه همگام باشند و مقادیر cleanerId جدید ناخواسته ذخیره نشوند.
      order.cleanerId = null;
      order.cleanerName = null;
      order.cleanerAvatar = null;
      order.cleanerPhone = null;
      order.acceptedAt = null;
    }
    let saved = store.updateOrder(order);
    if (isAcceptance) {
      store.recordAcceptance(saved.id, { actorRole: 'admin', actorId: null });
      saved = store.getOrder(saved.id);
    }
    if (savesAsPending) {
      saved = store.clearAcceptanceForReturnToPending(
        saved.id,
        previousStatus === 'PENDING'
          ? undefined
          : { actorRole: 'admin', actorId: null, previousWorkerId: previousCleanerId || null }
      );
    }
    if (previousStatus !== 'COMPLETED' && saved.status === 'COMPLETED') {
      store.onOrderEvent({ name: 'completed', order: saved });
    }
    if (previousStatus !== 'CANCELLED' && saved.status === 'CANCELLED') {
      store.recordImmediateAdminCancel(saved.id);
      saved = store.getOrder(saved.id);
    }

    const isWorkerReassigned =
      Boolean(previousCleanerId) &&
      Boolean(cleanerId) &&
      cleanerId !== previousCleanerId &&
      saved.cleanerId === cleanerId &&
      WORKER_ACTIVE_ORDER_STATUSES.includes(saved.status);

    if (isWorkerReassigned) {
      store.addNotification(
        previousCleanerId,
        saved.id,
        'ORDER_REASSIGNED',
        'تغییر متخصص سفارش',
        'این سفارش توسط پشتیبانی به متخصص دیگری واگذار شد.'
      );
      store.addNotification(
        saved.cleanerId,
        saved.id,
        'ORDER_ASSIGNED',
        'واگذاری سفارش جدید',
        'این سفارش توسط پشتیبانی به شما واگذار شد.'
      );
    }

    // متخصصی که با برگشت به PENDING کنار گذاشته شده، اعلان تغییر وضعیت را می‌گیرد (فقط اگر قبلاً متخصصی منتسب بوده باشد).
    const notifiedWorkerId = savesAsPending ? previousCleanerId : saved.cleanerId;
    if (saved.status !== previousStatus) {
      const statusText = 'وضعیت سفارش به «' + orderStatusLabel(saved.status) + '» تغییر کرد.';
      store.addNotification(
        saved.customerId,
        saved.id,
        'ORDER_STATUS',
        'وضعیت سفارش تغییر کرد',
        statusText
      );
      if (notifiedWorkerId && !isWorkerReassigned) {
        store.addNotification(
          notifiedWorkerId,
          saved.id,
          'ORDER_STATUS',
          'وضعیت سفارش تغییر کرد',
          statusText
        );
      }
    }
    return { code: 'ok', order: saved };
  });

  if (updated.code === 'wallet-debt') return res.status(409).json({success:false,code:'WORKER_WALLET_DEBT',message:'متخصص بدهی کمیسیون دارد و تا تسویه نمی‌تواند سفارش تازه بپذیرد.'});
  if (updated.code === 'not-qualified') return res.status(403).json({ success: false, code: 'NOT_QUALIFIED', message: 'درجهٔ این متخصص برای سطح قفل‌شدهٔ سفارش کافی نیست.' });
  if (updated.code === 'not-target') return res.status(403).json({ success: false, code: 'DIRECT_REQUEST_FORBIDDEN', message: 'درخواست طلایی را نمی‌توان به متخصص دیگری سپرد.' });
  if (updated.code === 'missing') return res.status(404).json({ success: false, message: 'سفارش یافت نشد.' });
  if (updated.code === 'bad-cleaner') {
    return res.status(400).json({ success: false, message: 'متخصص معتبر یافت نشد.' });
  }
  if (updated.code === 'unapproved') {
    return res.status(400).json({ success: false, message: 'متخصص هنوز تایید نشده است.' });
  }
  if (updated.code === 'not-accepted') {
    return res.status(400).json({
      success: false,
      message: 'این سفارش هنوز توسط متخصصی پذیرفته نشده است و نمی‌توان آن را تکمیل‌شده ثبت کرد.'
    });
  }
  if (updated.code === 'cancelled-to-completed') {
    return res.status(400).json({
      success: false,
      message: 'سفارش لغوشده را نمی‌توان انجام‌شده ثبت کرد.'
    });
  }
  if (updated.code === 'worker-change-on-close') {
    return res.status(400).json({
      success: false,
      message: 'تغییر متخصص همراه با تکمیل یا لغو سفارش ممکن نیست. اول متخصص جدید را به سفارش اختصاص دهید، بعد وضعیت را تغییر دهید.'
    });
  }
  if (updated.code === 'needs-worker') {
    return res.status(400).json({
      success: false,
      message: 'برای فعال کردن این سفارش، اول یک متخصص تأییدشده به آن اختصاص دهید.'
    });
  }
  if (updated.code === 'bad-status') {
    return res.status(400).json({
      success: false,
      message: 'وضعیت سفارش معتبر نیست.',
      allowed: ADMIN_ORDER_STATUSES
    });
  }
  if (updated.code === 'cancel-request-locked') {
    return res.status(400).json({
      success: false,
      message: 'درخواست لغو مشتری رد نمی‌شود. فقط تأیید آن ممکن است.'
    });
  }
  if (updated.code === 'bad-fault') {
    return res.status(400).json({ success: false, message: 'مسئول لغو معتبر نیست.' });
  }
  if (updated.code === 'fault-increase-unsupported') {
    return res.status(400).json({
      success: false,
      message: 'افزایش جریمه بعد از لغو نهایی در این نسخه انجام نمی‌شود.'
    });
  }
  res.json({ success: true, order: updated.order });
});

app.delete('/api/admin/orders/:orderId', (_req, res) => {
  res.status(405).json({
    success: false,
    message: 'حذف سفارش ممکن نیست. برای بستن سفارش، وضعیت آن را لغو کنید.',
  });
});

// ------------------- مسیر وب داشبورد ادمین (ADMIN WEB DASHBOARD) -------------------
app.get('/admin/tariff.js', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminTariff.js'));
});

app.get('/admin/site-settings.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminSiteSettings.js'));
});

app.get('/admin/tiers.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminTiers.js'));
});

app.get('/admin/completion.js', (req,res) => res.type('application/javascript').sendFile(path.join(__dirname,'adminCompletion.js')));
app.get('/admin/services.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminServices.js'));
});
app.get('/admin/offer-policy.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminOfferPolicy.js'));
});
app.get('/admin/tier-lock.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminTierLock.js'));
});
app.get('/admin/commission.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminCommission.js'));
});
app.get('/admin/payment.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminPayment.js'));
});
app.get('/admin/service-areas.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminServiceAreas.js'));
});
app.get('/admin/worker-bank.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminWorkerBank.js'));
});
app.get('/admin/worker-compliance.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminWorkerCompliance.js'));
});

app.get('/admin/points.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'adminPoints.js'));
});

app.get('/admin', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const identityJson = sourceIdentityScriptJson(SOURCE_IDENTITY);
  res.send(`
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>داشبورد مدیریت اپ پاکشو</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css" rel="stylesheet" type="text/css" />
  <style>
    body { font-family: Vazirmatn, sans-serif; background-color: #F6F2E6; color: #1F2A28; padding: 24px 20px !important; }
    *, *::before, *::after { box-sizing: border-box; }
    .admin-layout { width: 100%; max-width: 72rem; margin-inline: auto; text-align: right; overflow-wrap: anywhere; }
    .admin-layout [hidden] { display: none !important; }
    .admin-layout header { flex-wrap: wrap; gap: 16px; flex-direction: column; align-items: center; text-align: center; }
    .admin-layout header > div { flex: 1 1 100%; min-width: 0; text-align: center; }
    .admin-layout header :is(h1, p) { text-align: center; }
    .admin-layout .admin-tabs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      grid-auto-rows: 44px;
      gap: 8px;
      overflow: visible;
    }
    .admin-layout .admin-tabs > button {
      min-width: 0;
      width: 100%;
      height: 100%;
      padding: 0 4px;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      white-space: normal;
      line-height: 1.1;
      background: #fff;
      color: #1F2A28 !important;
      border: 1px solid #D8DEDB;
    }
    .admin-layout .admin-service-row { flex-wrap: nowrap; align-items: center; }
    .admin-layout .admin-service-title { flex: 1 1 auto; min-width: 0; text-align: right; }
    .admin-layout .admin-service-toggle {
      flex: 0 0 auto;
      width: auto;
      max-width: none;
      min-width: max-content;
      white-space: nowrap;
    }
    .admin-layout .admin-tabs > button.border-sky-400 {
      background: #11766F;
      border-color: #11766F;
      color: #FFFFFF !important;
    }
    #statsGrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    #statsGrid > div, #adminLogin { min-width: 0; text-align: center; }
    #adminLogin input { text-align: center; }
    #statsGrid > div > span { font-size: 13px; color: #6B7370; }
    #statsGrid h2 { font-size: 24px; font-weight: 900; line-height: 1.4; font-variant-numeric: tabular-nums; color: #11766F !important; }
    /* Keep the Persian zero as text and give its small Vazirmatn glyph a full-size outline. */
    #statsGrid .admin-stat-zero {
      display: inline-block;
      position: relative;
      -webkit-text-fill-color: transparent;
    }
    #totalRevenue { container-type: inline-size; }
    #totalRevenue .admin-revenue-value {
      display: block; direction: ltr; white-space: nowrap; overflow-wrap: normal;
      font-size: min(1em, calc(100cqi / var(--revenue-length) * 1.35));
    }
    #totalRevenue .admin-revenue-unit { display: block; font-size: .75rem; color: #6B7370; }
    #totalRevenue .admin-revenue-row + .admin-revenue-row { margin-block-start: 8px; }
    #statsGrid .admin-stat-zero::after {
      content: '';
      position: absolute;
      inset: 50% auto auto 50%;
      transform: translate(-50%, -50%);
      width: 13px;
      height: 21px;
      border: 3px solid currentColor;
      border-radius: 50%;
    }
    .admin-layout :is(div, section, header, form, fieldset, li):is(.rounded-xl, .rounded-2xl) { border-radius: 16px; }
    .admin-layout [class~="text-[10px]"] { font-size: 12px; }
    .admin-layout .admin-panel { min-width: 0; margin-block-start: 26px; }
    .admin-panel > :is(h2, h3) { text-align: center; font-size: 1.2rem; line-height: 1.5; }
    .admin-panel :is(h4, legend) { text-align: center; }
    .admin-panel legend { padding-inline: 8px; }
    .admin-panel > p, .admin-settings-group > p { max-width: 62ch; margin-inline: auto; line-height: 1.8; }
    .admin-panel [role="status"]:empty { display: none; }
    .admin-panel [role="status"] { text-align: center; }
    .admin-settings-group { margin-block-start: 18px; padding: 16px; border: 1px solid #D8DEDB; border-radius: 16px; background: #fff; }
    .admin-settings-group:not(.admin-field-grid) > * + * { margin-block-start: 12px; }
    .admin-field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; width: 100%; max-width: 48rem; margin-inline: auto; }
    .admin-field-grid-single { max-width: 24rem; grid-template-columns: minmax(0, 1fr); }
    .admin-field-grid > :is(p, h4, div.admin-field-grid, button), .admin-field-wide { grid-column: 1 / -1; }
    .admin-panel :is(label, .admin-field) { min-width: 0; }
    .admin-field, .admin-panel label:has(:is(input:not([type="checkbox"], [type="radio"]), select, textarea)) {
      display: grid; gap: 6px; align-content: end; text-align: center; font-size: .875rem; line-height: 1.5;
    }
    .admin-panel label:has(input[type="checkbox"]) {
      display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 10px;
      border: 1px solid #D8DEDB; border-radius: 12px; background: #fff; text-align: start;
    }
    .admin-panel label:has(input[type="checkbox"]) input { width: 18px; height: 18px; margin: 0; flex: 0 0 18px; accent-color: #11766F; }
    .admin-panel :is(input:not([type="checkbox"], [type="radio"], [type="hidden"]), select, textarea) {
      display: block; width: 100%; min-height: 44px; padding: 8px 12px; margin-block: 0;
      border: 1px solid #D8DEDB; border-radius: 12px; font-size: .9375rem; text-align: center;
    }
    .admin-panel textarea { text-align: start; resize: vertical; }
    .admin-panel input[type="datetime-local"] { direction: ltr; }
    .admin-panel select { text-align-last: center; text-overflow: ellipsis; }
    .admin-panel input:focus-visible, .admin-panel select:focus-visible, .admin-panel textarea:focus-visible, .admin-panel button:focus-visible { outline: 2px solid #11766F; outline-offset: 2px; }
    .admin-actions { display: flex; flex-wrap: wrap; justify-content: center; align-items: stretch; gap: 8px; }
    .admin-panel button { padding: 8px 14px; line-height: 1.4; text-align: center; }
    .admin-panel :is(.admin-settings-group, fieldset) { min-inline-size: 0; }
    .admin-card-list > *, .admin-panel pre { min-width: 0; overflow-wrap: anywhere; }
    .admin-panel pre { white-space: pre-wrap; }
    .admin-order-details { width: 100%; min-width: 0; }
    .admin-order-heading { flex-wrap: wrap; justify-content: center; }
    .admin-order-code { flex: 0 0 100%; direction: ltr; unicode-bidi: isolate; text-align: center; }
    .admin-order-actions { width: 100%; align-items: center; }
    .admin-order-amount { width: 100%; text-align: center; }
    #ordersList .admin-order-details p, #ordersList .admin-order-heading > span,
    #ordersList .admin-order-actions button, #ordersList .admin-order-amount { font-size: 16px; line-height: 1.6; }
    @media (max-width: 640px) {
      .admin-layout .admin-panel { margin-block-start: 22px; }
      .admin-field-grid { grid-template-columns: minmax(0, 1fr); }
      .admin-settings-group { padding: 12px; }
    }
    .admin-layout > section :is(h2, h3) { font-size: 1.125rem; font-weight: 700; line-height: 1.6; }
    .admin-layout :is(fieldset, input, select, textarea, button, img) { min-width: 0; max-width: 100%; }
    .admin-layout section .flex > * { min-width: 0; }
    .admin-layout section .overflow-x-auto { max-width: 100%; }
    /* هم‌رنگی با اپ مشتری و متخصص: کرم، سفید، تیل و کهربایی (از tokens اپ) */
    .bg-slate-950, .bg-slate-900, .bg-slate-800 { background-color: #FFFFFF !important; }
    .bg-slate-700, .bg-slate-600 { background-color: #E6F3F2 !important; }
    .border-slate-700, .border-slate-600, .border-slate-800 { border-color: rgba(31, 42, 40, 0.12) !important; }
    .text-white, .text-slate-100, .text-slate-200 { color: #1F2A28 !important; }
    .text-slate-300, .text-slate-400, .text-slate-500 { color: #6B7370 !important; }
    .bg-sky-700, .bg-sky-600, .bg-emerald-700, .bg-emerald-600 { background-color: #11766F !important; color: #FFFFFF !important; }
    .bg-amber-700, .bg-amber-600 { background-color: #B45309 !important; color: #FFFFFF !important; }
    .text-sky-300, .text-sky-400, .text-emerald-300, .text-emerald-400 { color: #0E635D !important; }
    .text-amber-300, .text-amber-400 { color: #B45309 !important; }
    .text-red-300, .text-red-400 { color: #B91C1C !important; }
    .bg-red-700, .bg-red-600 { background-color: #B91C1C !important; color: #FFFFFF !important; }
    .admin-layout [class~="bg-emerald-500/20"] { background-color: #E6F3F2; color: #0E635D !important; }
    .admin-layout [class~="bg-rose-500/20"] { background-color: #FDECEC; color: #B91C1C !important; }
    .admin-layout [class~="bg-amber-500/20"], .admin-layout .bg-slate-700.text-slate-400 {
      background-color: #F1EFE8 !important;
      color: #4B5552 !important;
    }
    .admin-layout :is(.bg-rose-600, .bg-rose-700) { background-color: #B91C1C; color: #FFFFFF !important; }
    input, select, textarea { background-color: #FFFFFF !important; color: #1F2A28 !important; }
    button:disabled { opacity: 0.55; }
    /* اندازه‌ی یکسان دکمه‌ها با اپ‌ها: حداقل ۴۴ پیکسل و گوشه‌ی ۱۲ */
    button { min-height: 44px; border-radius: 12px; }
    .admin-layout :is(header, form, #statsGrid > div, .admin-tabs > button, .rounded-xl, .rounded-2xl),
    .admin-layout :is(input, select, textarea) {
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(0, 0, 0, 0.04);
    }
    @media (max-width: 640px) {
      body { padding-block: 16px !important; }
      h1 { font-size: 1.15rem !important; line-height: 1.6; }
      .flex { flex-wrap: wrap; }
      .admin-layout .admin-tabs, #statsGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  </style>
</head>
<body class="min-h-screen p-4 md:p-8">
  <div class="admin-layout max-w-6xl mx-auto space-y-6">

    <!-- هدر -->
    <header id="adminHeader" hidden class="bg-slate-800 border border-slate-700 rounded-2xl p-6 flex justify-between items-center shadow-lg">
      <div>
        <h1 class="text-2xl font-black text-sky-400">داشبورد مدیریت اپ پاکشو</h1>
        <p class="text-xs text-slate-400 mt-1">مدیریت سفارش‌ها، تایید مدارک متخصصین و آمار کل سامانه</p>
      </div>
      <button onclick="logoutAdmin()" class="bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold px-4 py-2 rounded-xl transition shadow">خروج مدیر</button>
      <button id="dashboardRefresh" onclick="loadAllData()" class="bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold px-4 py-2 rounded-xl transition shadow">
        🔄 بروزرسانی اطلاعات
      </button>
    </header>

    <form id="adminLogin" hidden class="bg-slate-800 border border-slate-700 rounded-2xl p-6 space-y-3 max-w-md">
      <h2 class="my-5 mb-8 text-2xl font-black text-center">ورود مدیر</h2>
      <p id="adminLoginMessage" role="alert" class="text-sm text-amber-300"></p>
      <div class="grid grid-cols-2 gap-2">
        <input id="adminPassword" name="password" type="password" autocomplete="current-password" dir="ltr" aria-label="رمز مدیر" placeholder="رمز را وارد کنید" class="block w-full border border-slate-600 rounded-xl p-2 placeholder:text-slate-400" />
        <button type="button" id="adminPasswordToggle" aria-pressed="false" class="w-full bg-slate-700 text-white px-3 py-2 rounded-xl">نمایش</button>
        <button type="submit" class="w-full bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl">ورود</button>
        <button type="button" id="adminRecoverOpen" class="w-full bg-slate-700 text-white font-bold px-4 py-2 rounded-xl">رمزم را گم کرده‌ام</button>
      </div>
    </form>

    <form id="adminRecover" hidden class="bg-slate-800 border border-slate-700 rounded-2xl p-6 space-y-3 max-w-md">
      <h2 class="text-lg font-bold">رمز تازه</h2>
      <p id="adminRecoverMessage" role="alert" class="text-sm text-amber-300"></p>
      <p class="text-sm">کد به گوشی ثبت‌شدهٔ مدیر می‌رود. رمز تازه را همین‌جا بگذارید. برای کسی فرستاده نمی‌شود.</p>
      <label for="adminRecoverCode" class="block text-sm">کد گوشی</label>
      <input id="adminRecoverCode" inputmode="numeric" autocomplete="one-time-code" dir="ltr" class="block w-full border border-slate-600 rounded-xl p-2" />
      <label for="adminRecoverPassword" class="block text-sm">رمز تازه، دست‌کم دوازده حرف یا عدد</label>
      <input id="adminRecoverPassword" type="password" autocomplete="new-password" dir="ltr" class="block w-full border border-slate-600 rounded-xl p-2" />
      <label for="adminRecoverAgain" class="block text-sm">تکرار رمز تازه</label>
      <input id="adminRecoverAgain" type="password" autocomplete="new-password" dir="ltr" class="block w-full border border-slate-600 rounded-xl p-2" />
      <button type="button" id="adminRecoverSend" class="bg-sky-700 text-white font-bold px-4 py-2 rounded-xl">فرستادن کد</button>
      <button type="submit" class="bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl">ذخیرهٔ رمز تازه</button>
    </form>

    <div id="adminDesk" hidden>
    <p id="statsMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
    <!-- کارت‌های آمار -->
    <div class="grid gap-2" id="statsGrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
      <div class="bg-slate-800 border border-slate-700 p-2 rounded-lg text-center">
        <span class="block text-[9px] leading-tight text-slate-400">کل سفارش‌ها</span>
        <h2 id="totalOrders" class="text-base font-black text-sky-400 mt-0">-</h2>
      </div>
      <div class="bg-slate-800 border border-slate-700 p-2 rounded-lg text-center">
        <span class="block text-[9px] leading-tight text-slate-400">در انتظار بررسی مدارک</span>
        <h2 id="pendingWorkers" class="text-base font-black text-amber-400 mt-0">-</h2>
      </div>
      <div class="bg-slate-800 border border-slate-700 p-2 rounded-lg text-center">
        <span class="block text-[9px] leading-tight text-slate-400">تعداد متخصصین</span>
        <h2 id="totalWorkers" class="text-base font-black text-emerald-400 mt-0">-</h2>
      </div>
      <div class="bg-slate-800 border border-slate-700 p-2 rounded-lg text-center">
        <span id="revenueLabel" class="block text-[9px] leading-tight text-slate-400">درآمد کل (تومان)</span>
        <h2 id="totalRevenue" class="text-base font-black text-purple-400 mt-0">-</h2>
      </div>
    </div>

    <div id="otpReview" hidden class="bg-slate-800 border border-slate-700 p-4 rounded-xl"></div>

    <!-- تب‌ها -->
    <div class="admin-tabs mt-6 flex border-b border-slate-700 gap-4 text-sm font-bold overflow-x-auto">
      <button id="tabWorkersBtn" onclick="showWorkerManagement()" class="pb-3 border-b-2 border-sky-400 text-sky-400 text-xs whitespace-nowrap">مدیریت متخصصین</button>
      <button id="tabWorkerVerificationBtn" onclick="showWorkerVerification()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white text-xs whitespace-nowrap">تأیید مدارک</button>
      <button id="tabWorkerComplianceBtn" onclick="switchTab('workerCompliance'); loadAdminWorkerCompliance()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white text-xs whitespace-nowrap">قرارداد و سفته</button>
      <button id="tabOrdersBtn" onclick="switchTab('orders')" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">
        📦 مدیریت سفارش‌ها
      </button>
      <button id="tabTariffsBtn" onclick="switchTab('tariffs')" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">
        تعرفه خدمات
      </button>
      <button id="tabTiersBtn" onclick="switchTab('tiers'); loadAdminTiers()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">
        قانون درجه‌ها
      </button>
      <button id="tabCompletionBtn" onclick="switchTab('completion'); loadAdminCompletion()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">سیاست پایان کار</button>
      <button id="tabCommissionBtn" onclick="switchTab('commission'); loadAdminCommission()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">کمیسیون شرکت</button>
      <button id="tabOfferPolicyBtn" onclick="switchTab('offerPolicy'); loadAdminOfferPolicy(); loadAdminCustomerRequestPolicy(); loadAdminOfferReport(); loadAdminFeatureSwitches()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">قیمت پیشنهاد متخصص</button>
      <button id="tabTierLockBtn" onclick="switchTab('tierLock'); loadAdminTierLock()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">قفل سطح سفارش</button>
      <button id="tabServicesBtn" onclick="switchTab('services'); loadAdminServices()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">خدمات فعال</button>
      <button id="tabSiteFeaturesBtn" onclick="switchTab('siteFeatures'); loadAdminSiteFeatures()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">قابلیت‌های سایت</button>
      <button id="tabDiscountCodesBtn" onclick="switchTab('discountCodes'); loadAdminDiscountCodes()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">کدهای تخفیف</button>
      <button id="tabPaymentBtn" onclick="switchTab('payment'); loadAdminPayment()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">تنظیمات پرداخت</button>
      <button id="tabAreasBtn" onclick="switchTab('areas'); loadAdminAreas()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">شهرها و محله‌ها</button>
      <button id="tabPointsBtn" onclick="switchTab('points'); loadAdminPoints()" class="pb-3 border-b-2 border-transparent text-slate-400 hover:text-white">
        قانون امتیاز
      </button>
    </div>

    <!-- محتوای متخصصین -->
    <div id="tabWorkers" class="admin-panel space-y-4">
      <h3 class="text-lg font-bold text-white">لیست متخصصین و درخواست‌های احراز هویت</h3>
      <p id="workersMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <p id="workersActionMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div id="workersList" class="admin-card-list space-y-3">
        <p class="text-xs text-slate-400">در حال بارگذاری...</p>
      </div>
    </div>

    <!-- محتوای سفارش‌ها -->
    <div id="tabOrders" class="admin-panel space-y-4 hidden">
      <h3 class="text-lg font-bold text-white">لیست تمامی سفارش‌ها</h3>
      <p id="ordersMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <p id="ordersActionMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div id="ordersList" class="admin-card-list space-y-3">
        <p class="text-xs text-slate-400">در حال بارگذاری...</p>
      </div>
    </div>

    <section id="tabTariffs" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">تعرفه خدمات</h3>
      <p class="text-sm text-slate-300">نرخ‌های تازه را ابتدا در پیش‌نویس ذخیره کنید و سپس زمان انتشار را تأیید کنید. مبلغ سفارش‌های ثبت‌شده تغییر نمی‌کند.</p>
      <p id="tariffMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div class="admin-actions">
        <button id="tariffRefresh" type="button" onclick="loadAdminTariff()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی تعرفه</button>
        <button id="tariffRetry" type="button" onclick="retryAdminTariff()" hidden class="bg-amber-700 px-4 py-2 rounded-xl">بررسی نتیجه تلاش قبلی</button>
      </div>
      <div id="tariffContent" class="space-y-4"></div>
    </section>

    <section id="tabTiers" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">قانون درجه‌های متخصص</h3>
      <p class="text-sm text-slate-300">تا وقتی نسخهٔ فعالی ثبت نشده، پیش‌فرض سامانه به کار می‌رود: نقره‌ای با ۲۰ سفارش موفق و میانگین ستارهٔ حداقل ۴، طلایی با ۱۰۰ سفارش موفق و میانگین حداقل ۴٫۵. متخصصی که هنوز ستاره‌ای نگرفته شرط میانگین را ندارد. هر تغییر نسخهٔ جدید می‌سازد و نسخه‌های قبلی می‌مانند. درجهٔ متخصص پایین نمی‌آید و با تکمیل سفارش بعدی‌اش به‌روز می‌شود.</p>
      <p id="tierMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div class="admin-actions">
        <button id="tierRefresh" type="button" onclick="loadAdminTiers()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی قانون درجه‌ها</button>
      </div>
      <div id="tierContent" class="space-y-4"></div>
    </section>

    <section id="tabCompletion" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">سیاست پایان کار</h3>
      <p>پیش‌فرض: ثبت متخصص و تأیید مشتری؛ اختلاف با مدیر. تغییر سیاست فقط برای درخواست‌های پایان کار جدید است.</p>
      <div class="admin-field-grid admin-field-grid-single">
        <div class="admin-field">
          <label for="completionMode">روش تأیید پایان کار</label>
          <select id="completionMode" disabled class="bg-slate-900 border rounded p-2">
            <option value="customer_confirmation">ثبت متخصص و تأیید مشتری</option>
            <option value="worker_only">فقط تأیید متخصص</option>
          </select>
        </div>
      </div>
      <p id="completionMessage" role="status" aria-live="polite"></p>
      <div class="admin-actions">
        <button id="completionRefresh" type="button" onclick="loadAdminCompletion()" class="bg-sky-700">بازخوانی سیاست جاری</button>
        <button id="completionSave" type="button" disabled onclick="saveAdminCompletion()" class="bg-emerald-700">ذخیره سیاست</button>
      </div>
    </section>
    <section id="tabCommission" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">کمیسیون شرکت</h3>
      <p class="text-sm text-slate-300">درصد کمیسیون همه خدمات این شرکت را ثبت کنید. پیش‌فرض ۲۵٪ است و پیش‌فرض مشمول فقط دستمزد پایه است. گزارش دستمزد و واریز در این مرحله هنوز فعال نیست.</p>
      <div class="admin-field-grid admin-field-grid-single">
        <div class="admin-field">
          <label for="commissionRate" class="block text-sm">درصد کمیسیون</label>
          <input id="commissionRate" type="text" inputmode="decimal" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
        </div>
      </div>
      <fieldset class="space-y-2">
        <legend class="text-sm">اجزای مشمول کمیسیون</legend>
        <label class="block text-sm"><input type="checkbox" id="commissionRuleBaseWage" disabled /> دستمزد پایه</label>
        <label class="block text-sm"><input type="checkbox" id="commissionRuleOvertime" disabled /> اضافه‌کاری</label>
        <label class="block text-sm"><input type="checkbox" id="commissionRuleTools" disabled /> هزینه ابزار</label>
        <label class="block text-sm"><input type="checkbox" id="commissionRuleAncillary" disabled /> هزینه‌های جانبی</label>
        <label class="block text-sm"><input type="checkbox" id="commissionRuleGolden" disabled /> فوق‌العاده طلایی</label>
      </fieldset>
      <p id="commissionMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div class="admin-actions">
        <button id="commissionRefresh" type="button" onclick="loadAdminCommission()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی درصد جاری</button>
        <button id="commissionSave" type="button" onclick="saveAdminCommission()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره درصد</button>
      </div>
    </section>
    <section id="tabSiteFeatures" class="admin-panel space-y-4 hidden" hidden>
      <h2 class="text-lg font-bold">قابلیت‌های سایت</h2>
      <p id="siteFeaturesMessage" role="status"></p>
      <fieldset id="siteFeatureControls" class="space-y-3" disabled>
        <label class="block"><input type="checkbox" id="site_extras"> امکانات تکمیلی سایت</label>
        <label class="block"><input type="checkbox" id="detergent_package"> بستهٔ مواد شوینده</label>
      </fieldset>
    </section>
    <section id="tabDiscountCodes" class="admin-panel space-y-4 hidden" hidden>
      <h2 class="text-lg font-bold">کدهای تخفیف</h2>
      <p id="discountCodesMessage" role="status"></p>
      <fieldset id="discountCodeControls" class="space-y-4" disabled>
        <form id="discountCodeForm" onsubmit="createAdminDiscountCode(event)" class="space-y-3 bg-slate-800 rounded-xl p-4">
          <div class="admin-field-grid">
            <label class="block">کد تخفیف <input name="code" required dir="ltr" class="bg-slate-900 rounded p-2"></label>
            <label class="block">درصد تخفیف <input name="percent" type="number" required min="1" max="100" step="1" class="bg-slate-900 rounded p-2"></label>
            <label class="block">انقضا (اختیاری، به وقت دستگاه شما) <input name="expiresAt" type="datetime-local" class="bg-slate-900 rounded p-2"></label>
            <label class="block">سقف استفاده (اختیاری) <input name="maxUses" type="number" min="1" step="1" class="bg-slate-900 rounded p-2"></label>
          </div>
          <div class="admin-actions"><button class="bg-sky-700 px-4 py-2 rounded-xl">ساخت کد تخفیف</button></div>
        </form>
        <ul id="discountCodeList" class="space-y-2"></ul>
      </fieldset>
    </section>
    <section id="tabServices" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">خدمات فعال</h3>
      <p class="text-sm text-slate-300">هر خدمتی را که خاموش کنید در اپ مشتری و متخصص دیده نمی‌شود و سفارش تازه برای آن ثبت نمی‌شود. سفارش‌های قبلی تغییر نمی‌کنند و با روشن‌کردن دوباره همه‌چیز برمی‌گردد.</p>
      <p id="servicesMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <ul id="servicesList" class="space-y-2"></ul>
    </section>
    <section id="tabOfferPolicy" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">قیمت پیشنهاد متخصص</h3>
      <p class="text-sm text-slate-300">هر متخصص می‌تواند زیر ۱۰۰٪ تعرفه قیمت بگذارد، تا همین حداقل مشترک. سقف بالاتر از تعرفه به درجه بستگی دارد: خاکستری صفر درصد اضافه (سقف ۱۰۰)، نقره‌ای ۱۱۰ و طلایی ۱۳۰. ترتیب ذخیره‌شده حداقل ≤ خاکستری ≤ نقره‌ای ≤ طلایی است. پیشنهادهای قبلاً ثبت‌شده تغییر نمی‌کنند. حدود مشتری جداست و پایین همین برگه است.</p>
      <div class="admin-field-grid">
        <div class="admin-field">
          <label for="offerPolicyMin" class="block text-sm">حداقل درصد تعرفه (همهٔ متخصصان؛ زیر ۱۰۰٪)</label>
          <input id="offerPolicyMin" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
        </div>
        <div class="admin-field">
          <label for="offerPolicyMax" class="block text-sm">حداکثر درصد تعرفه (متخصص خاکستری)</label>
          <input id="offerPolicyMax" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
        </div>
        <div class="admin-field">
          <label for="offerPolicySilver" class="block text-sm">حداکثر درصد تعرفه (متخصص نقره‌ای)</label>
          <input id="offerPolicySilver" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
        </div>
        <div class="admin-field">
          <label for="offerPolicyGold" class="block text-sm">حداکثر درصد تعرفه (متخصص طلایی و طلایی پلاس)</label>
          <input id="offerPolicyGold" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
        </div>
      </div>
      <p id="offerPolicyMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div class="admin-actions">
        <button id="offerPolicyRefresh" type="button" onclick="loadAdminOfferPolicy()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی تنظیم جاری</button>
        <button id="offerPolicySave" type="button" onclick="saveAdminOfferPolicy()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره تنظیم</button>
      </div>
      <div class="admin-settings-group">
        <h3 class="font-bold pt-4">حدود درخواست ساعت دلخواه مشتری</h3>
        <div class="admin-field-grid">
          <div class="admin-field">
            <label for="customerRequestMin" class="block text-sm">حداقل درصد تعرفه (مشتری)</label>
            <input id="customerRequestMin" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
          </div>
          <div class="admin-field">
            <label for="customerRequestMax" class="block text-sm">حداکثر درصد تعرفه (مشتری)</label>
            <input id="customerRequestMax" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
          </div>
        </div>
        <p id="customerRequestPolicyMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
        <div class="admin-actions">
          <button id="customerRequestPolicyRefresh" type="button" onclick="loadAdminCustomerRequestPolicy()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی تنظیم مشتری</button>
          <button id="customerRequestPolicySave" type="button" onclick="saveAdminCustomerRequestPolicy()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره حدود مشتری</button>
        </div></div>
        <div class="admin-settings-group">
          <h4 class="text-base font-bold pt-4">کلید کلی قابلیت</h4>
          <p class="text-sm text-slate-300">با خاموش‌کردن این کلید، فهرست پیشنهادها برای مشتریان خالی می‌شود و هیچ پیشنهاد تازه‌ای رزرو نمی‌شود. سفارش‌های ثبت‌شده تغییر نمی‌کنند. برای یک متخصص مشخص، دکمهٔ «غیرفعال‌سازی قیمت پیشنهاد» را در کارت او در تب متخصصان بزنید.</p>
          <p id="offerGlobalState" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
          <div class="admin-actions">
            <button id="offerGlobalToggle" type="button" onclick="toggleGlobalOffers()" disabled class="bg-amber-700 px-4 py-2 rounded-xl">…</button>
          </div>
        </div>
          <div class="admin-settings-group">
            <h4 class="text-base font-bold pt-4">گزارش متخصص‌های مشکوک (فقط نمایشی)</h4>
            <p class="text-sm text-slate-300">این گزارش هیچ محدودیتی اعمال نمی‌کند و فقط برای بررسی مدیر است. پرچم «قیمت نزدیک حداقل»: دست‌کم ۳ رزرو با قیمتی تا ۱۰٪ بالاتر از حداقل. پرچم «مشتری تکراری با قیمت پایین»: دست‌کم ۳ رزرو یک مشتری با قیمت ≤ ۸۵٪ تعرفه. مشتری تکراری به‌خودیِ‌خود خلاف نیست.</p>
            <p id="offerReportMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
            <ul id="offerReportList" class="space-y-2"></ul>
            <div class="admin-actions">
              <button id="offerReportRefresh" type="button" onclick="loadAdminOfferReport()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی گزارش</button>
            </div>
          </div>
        </section>
        <section id="tabTierLock" class="admin-panel space-y-4 hidden" hidden>
          <h3 class="text-lg font-bold">قفل سطح سفارش معمولی</h3>
          <p class="text-sm text-slate-300">این تنظیم جدا از «قیمت پیشنهاد متخصص» است. مشتری در سفارش معمولی سطح را انتخاب می‌کند و قیمت همان لحظه قفل می‌شود. خاکستری همیشه ۱۰۰٪ تعرفه است و فیلد ندارد. نقره‌ای و طلایی را اینجا تعیین کنید. ضریب فقط روی نرخ پایه می‌نشیند؛ هزینهٔ ثابت جانبی ضرب نمی‌شود. نظافت راه‌پله و مشاعات قیمت ثابت می‌ماند. سفارش‌های قبلی با تغییر این تنظیم عوض نمی‌شوند.</p>
          <p class="text-sm">خاکستری: ۱۰۰٪ (ثابت)</p>
          <div class="admin-field-grid">
            <div class="admin-field">
              <label for="tierLockSilver" class="block text-sm">درصد تعرفه برای سطح نقره‌ای</label>
              <input id="tierLockSilver" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
            </div>
            <div class="admin-field">
              <label for="tierLockGold" class="block text-sm">درصد تعرفه برای سطح طلایی</label>
              <input id="tierLockGold" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
            </div>
          </div>
          <p id="tierLockMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
          <div class="admin-actions">
            <button id="tierLockRefresh" type="button" onclick="loadAdminTierLock()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی تنظیم جاری</button>
            <button id="tierLockSave" type="button" onclick="saveAdminTierLock()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره تنظیم</button>
          </div>
          <div class="admin-settings-group">
            <h3 class="text-base font-bold pt-4">درخواست طلایی</h3>
            <p class="text-sm text-slate-300">این درصد مستقل از درصد طلایی بالاست. قیمت درخواست مستقیم یک متخصص همیشه همین درصدِ نرخ پایه است، حتی اگر آن متخصص خاکستری باشد و حتی برای نظافت راه‌پله. مهلت پاسخ جدا ذخیره می‌شود. ذخیرهٔ این بخش درصد سطح سفارش را عوض نمی‌کند.</p>
            <div class="admin-field-grid">
              <div class="admin-field">
                <label for="goldenRequestPercent" class="block text-sm">درصد درخواست طلایی</label>
                <input id="goldenRequestPercent" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
              </div>
              <div class="admin-field">
                <label for="goldenRequestWindow" class="block text-sm">مهلت پاسخ متخصص (دقیقه)</label>
                <input id="goldenRequestWindow" type="text" inputmode="numeric" dir="ltr" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
              </div>
            </div>
            <div class="admin-actions">
              <button id="goldenRequestSave" type="button" onclick="saveAdminGoldenRequest()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره درخواست طلایی</button>
            </div>
          </div>
        </section>
        <section id="tabAreas" class="admin-panel space-y-4 hidden" hidden>
          <h3 class="text-lg font-bold">شهرها و محله‌های تحت پوشش شرکت</h3>
          <p class="text-sm text-slate-300">شهرها و محله‌های شرکت خود را وارد کنید. فهرست در فرم نشانی مشتری و محدوده فعالیت متخصص نمایش داده می‌شود. تغییر شهر پیش‌فرض، نشانی قبلی کاربران و سفارش‌ها را تغییر نمی‌دهد.</p>
          <p id="areasMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
          <div class="admin-actions">
            <button id="areasRefresh" type="button" onclick="loadAdminAreas()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی فهرست</button>
          </div>
          <div class="admin-field-grid admin-field-grid-single">
            <label class="block">شهر <select id="areasCity" onchange="selectAdminArea()" disabled class="bg-slate-800 border p-2 rounded-xl"></select></label>
            <button id="areasAdd" type="button" onclick="newAdminArea()" disabled class="bg-sky-700 px-4 py-2 rounded-xl">افزودن شهر</button>
            <label class="block">نام شهر <input id="areasName" maxlength="80" disabled class="bg-slate-800 border p-2 rounded-xl" /></label>
            <label class="block">محله‌ها؛ هر محله در یک خط <textarea id="areasNeighborhoods" rows="8" disabled class="block w-full bg-slate-800 border p-2 rounded-xl"></textarea></label>
            <label class="block"><input id="areasDefault" type="checkbox" disabled /> این شهر پیش‌فرض باشد</label>
          </div>
          <div class="admin-actions"><button id="areasSave" type="button" onclick="saveAdminArea()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره شهر و محله‌ها</button>
          </div>
        </section>

        <section id="tabPayment" class="admin-panel space-y-4 hidden" hidden>
          <h3 class="text-lg font-bold">تنظیمات پرداخت شرکت</h3>
          <p class="text-sm text-slate-300">هر استقرار تنظیم درگاه و حساب تسویه خودش را جدا نگه می‌دارد. تا وقتی درگاه پیاده‌سازی‌شده‌ای انتخاب و نزد همان درگاه تأیید نشده باشد، شارژ کیف پول متخصص انجام نمی‌شود. وارد کردن شماره حساب، مقصد تسویه بانکی را عوض نمی‌کند. رمز اتصال پس از ذخیره نمایش داده نمی‌شود و نباید در کد یا مخزن قرار بگیرد.</p>
          <p id="paymentState" class="text-sm text-slate-300"></p>
          <div class="admin-field-grid">
            <div class="admin-field">
              <label for="paymentMerchantId" class="block text-sm">شناسه پذیرنده</label>
              <input id="paymentMerchantId" type="text" dir="ltr" autocomplete="off" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
            </div>
            <div class="admin-field">
              <label for="paymentSettlementLabel" class="block text-sm">عنوان حساب تسویه اعلام‌شده</label>
              <input id="paymentSettlementLabel" type="text" autocomplete="off" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
            </div>
            <div class="admin-field">
              <label for="paymentSettlementReference" class="block text-sm">شماره حساب اعلام‌شده</label>
              <input id="paymentSettlementReference" type="text" dir="ltr" autocomplete="off" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
            </div>
            <div class="admin-field">
              <label for="paymentConnectionSecret" class="block text-sm">اطلاعات محرمانه اتصال</label>
              <input id="paymentConnectionSecret" type="password" dir="ltr" autocomplete="new-password" disabled class="block bg-slate-900 border border-slate-600 rounded-lg p-2" />
            </div>
          </div>
          <label for="paymentClearSecret" class="block text-sm"><input id="paymentClearSecret" type="checkbox" disabled /> حذف رمز ذخیره‌شده</label>
          <label for="paymentIsDefault" class="block text-sm"><input id="paymentIsDefault" type="checkbox" disabled /> پیش‌فرض سراسری این استقرار</label>
          <p id="paymentMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
          <div class="admin-actions">
            <button id="paymentRefresh" type="button" onclick="loadAdminPayment()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی تنظیمات پرداخت</button>
            <button id="paymentSave" type="button" onclick="saveAdminPayment()" disabled class="bg-emerald-700 px-4 py-2 rounded-xl">ذخیره تنظیمات پرداخت</button>
          </div>
        </section>

    <section id="tabWorkerCompliance" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">قرارداد همکاری و ضمانت متخصص</h3>
      <p class="text-sm text-slate-300">ابتدا مبلغ ضمانت را تعیین کنید، متن پیش‌فرض قرارداد را بازبینی و در صورت آمادگی منتشر کنید. تا انتشار قرارداد، پذیرش متخصص و تأیید ضمانت، دریافت سفارش جدید برای او فعال نمی‌شود. بررسی سفته الکترونیکی در این نسخه دستی است و اتصال خودکار به بانک/سامانه صادرکننده ادعا نمی‌شود.</p>
      <div class="admin-settings-group space-y-3">
        <h4 class="font-bold">تنظیم مبلغ ضمانت</h4>
        <div class="admin-field-grid">
          <label class="admin-field">مبلغ سفته <input id="workerGuaranteeAmount" type="number" min="1" step="1" dir="ltr" /></label>
          <label class="admin-field">واحد پول <select id="workerGuaranteeCurrency"><option value="تومان">تومان</option><option value="ریال">ریال</option></select></label>
        </div>
        <label class="admin-field"><span>تأیید مالک مبلغ ضمانت</span><input id="workerGuaranteeOwnerApproved" type="checkbox" /> پس از بررسی مبلغ و شرایط ضمانت، تأیید مالک را ثبت می‌کنم.</label>
        <label class="admin-field">یادداشت تأیید مالک <textarea id="workerGuaranteeOwnerApprovalNote" rows="2" maxlength="500" dir="rtl"></textarea></label>
        <p id="workerGuaranteeSettingsMessage" role="status" aria-live="polite"></p>
        <div class="admin-actions"><button type="button" onclick="loadAdminWorkerCompliance()" class="bg-sky-700">بازخوانی</button><button type="button" onclick="saveAdminWorkerGuaranteeSettings()" class="bg-emerald-700">ذخیره مبلغ ضمانت</button></div>
      </div>
      <div class="admin-settings-group space-y-3">
        <h4 class="font-bold">متن قرارداد همکاری</h4>
        <p id="workerAgreementVersion" class="text-sm text-slate-300"></p>
        <h5 class="font-bold">تاریخچه نسخه‌های قرارداد</h5>
        <ul id="workerAgreementVersions" class="space-y-2"></ul>
        <div id="workerAgreementHistory" class="hidden space-y-2"><p id="workerAgreementHistoryTitle" class="text-sm text-slate-300"></p><textarea id="workerAgreementHistoryContent" rows="12" readonly dir="rtl"></textarea></div>
        <label class="admin-field">متن پیش‌نویس قابل ویرایش <textarea id="workerAgreementEditor" rows="24" maxlength="50000" dir="rtl"></textarea></label>
        <p class="text-xs text-amber-300">متن پیش‌فرض یک پیش‌نویس اولیه است. پیش از انتشار، مشخصات طرفین و شروط حقوقی سفته را تکمیل و بازبینی کنید. انتشار نسخه جدید، پذیرش مجدد همه متخصصان را لازم می‌کند.</p>
        <div class="admin-settings-group space-y-2">
          <label class="admin-field"><input id="workerAgreementLegalReviewed" type="checkbox" /> متن کامل قرارداد را بررسی حقوقی کرده‌ام.</label>
          <label class="admin-field"><input id="workerAgreementOwnerApproved" type="checkbox" /> به‌عنوان مالک، انتشار همین نسخه را تأیید می‌کنم.</label>
          <label class="admin-field">یادداشت بررسی و تأیید (حداقل ۵ نویسه) <textarea id="workerAgreementApprovalNote" rows="2" maxlength="500" dir="rtl"></textarea></label>
        </div>
        <p id="workerAgreementMessage" role="status" aria-live="polite"></p>
        <div class="admin-actions"><button type="button" onclick="saveAdminWorkerAgreementDraft()" class="bg-sky-700">ذخیره پیش‌نویس</button><button type="button" onclick="publishAdminWorkerAgreement()" class="bg-emerald-700">انتشار نسخه قرارداد</button></div>
      </div>
      <div class="admin-settings-group space-y-3">
        <h4 class="font-bold">درخواست‌های ضمانت متخصصان</h4>
        <p class="text-xs text-slate-300">تأیید اولیه تصویر سفته کاغذی، دریافت اصل سفته و بررسی دستی سفته الکترونیکی سه اقدام جدا هستند. فقط دریافت اصل سفته یا تأیید مستند سفته الکترونیکی، دریافت سفارش را آزاد می‌کند.</p>
        <p id="workerGuaranteesMessage" role="status" aria-live="polite"></p>
        <ul id="workerGuaranteesList" class="space-y-3"></ul>
      </div>
    </section>

    <section id="tabPoints" class="admin-panel space-y-4 hidden" hidden>
      <h3 class="text-lg font-bold">قانون امتیاز</h3>
      <p class="text-sm text-slate-300">تا وقتی نسخهٔ فعالی ثبت نشده، پیش‌فرض سامانه به کار می‌رود: هر سفارش موفق ۵ امتیاز برای مشتری و ۵ امتیاز برای متخصص، و ۲ امتیاز اضافه برای متخصص وقتی مشتری ۵ ستاره بدهد. هر تغییر نسخهٔ جدید می‌سازد و امتیازهای قبلی عوض نمی‌شوند.</p>
      <p id="pointsMessage" role="status" aria-live="polite" class="text-sm text-amber-300"></p>
      <div class="admin-actions">
        <button id="pointsRefresh" type="button" onclick="loadAdminPoints()" class="bg-sky-700 px-4 py-2 rounded-xl">بازخوانی قانون امتیاز</button>
      </div>
      <div id="pointsContent" class="space-y-4"></div>
    </section>

    </div>
  </div>

  <details class="max-w-6xl mx-auto mt-6 text-xs text-slate-300">
    <summary id="sourceIdentitySummary" class="cursor-pointer">نسخه اجرا: مدیریت · نامشخص</summary>
    <pre id="sourceIdentityDetails" class="whitespace-pre-wrap select-text mt-2"></pre>
    <p>شناسه هنگام شروع سرور ثبت شده است.</p>
  </details>

  <script src="/admin/tariff.js"></script>
  <script src="/admin/site-settings.js"></script>
  <script src="/admin/tiers.js"></script>
<script src="/admin/points.js"></script>
  <script src="/admin/commission.js"></script>
  <script src="/admin/offer-policy.js"></script>
  <script src="/admin/tier-lock.js"></script>
  <script src="/admin/services.js"></script>
  <script src="/admin/payment.js"></script>
  <script src="/admin/service-areas.js"></script>
  <script src="/admin/worker-bank.js"></script>
  <script src="/admin/worker-compliance.js"></script>
  <script src="/admin/completion.js"></script>
  <script>
    const sourceIdentity = ${identityJson};
    const identityState = !sourceIdentity.commit || sourceIdentity.dirty == null ? 'منبع نامشخص'
      : sourceIdentity.dirty ? 'تغییرات ثبت‌نشده' : 'بدون تغییر ثبت‌نشده';
    const identityBranch = sourceIdentity.detached ? 'بدون شاخه (detached)' : sourceIdentity.branch || 'نامشخص';
    document.getElementById('sourceIdentitySummary').textContent = 'نسخه اجرا: مدیریت · ' +
      (sourceIdentity.commit ? sourceIdentity.commit.slice(0, 7) : 'نامشخص') + ' · ' + identityState;
    document.getElementById('sourceIdentityDetails').textContent = 'نسخه: ' + (sourceIdentity.commit || 'نامشخص') +
      '\\nشاخه: ' + identityBranch + '\\nوضعیت: ' + identityState;
    let adminToken = sessionStorage.getItem('paksho_admin_token') || '';

    function setAdminDeskOpen(open) {
      const header = document.getElementById('adminHeader');
      const desk = document.getElementById('adminDesk');
      if (header) header.hidden = !open;
      if (desk) desk.hidden = !open;
    }

    function showAdminLogin(message) {
      const form = document.getElementById('adminLogin');
      form.hidden = false;
      const messageBox = document.getElementById('adminLoginMessage');
      messageBox.textContent = message || '';
      messageBox.hidden = !message;
      setAdminDeskOpen(false);
    }

    function hideAdminLogin() {
      const form = document.getElementById('adminLogin');
      form.hidden = true;
      document.getElementById('adminLoginMessage').textContent = '';
      document.getElementById('adminPassword').value = '';
      setAdminDeskOpen(true);
    }

    function clearAdminSession() {
      adminToken = '';
      sessionStorage.removeItem('paksho_admin_token');
    }

    async function submitAdminLogin(password) {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      if (!data.success || !data.token) {
        showAdminLogin(data.message || 'ورود مدیر ناموفق بود');
        return false;
      }
      adminToken = data.token;
      sessionStorage.setItem('paksho_admin_token', adminToken);
      hideAdminLogin();
      return true;
    }

    async function ensureAdmin() {
      if (adminToken) {
        setAdminDeskOpen(true);
        return true;
      }
      showAdminLogin('');
      return false;
    }

    document.getElementById('adminPasswordToggle').addEventListener('click', () => {
      const input = document.getElementById('adminPassword');
      const button = document.getElementById('adminPasswordToggle');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      button.textContent = showing ? 'نمایش' : 'پنهان';
      button.setAttribute('aria-pressed', String(!showing));
    });

    document.getElementById('adminLogin').addEventListener('submit', async (event) => {
      event.preventDefault();
      const password = document.getElementById('adminPassword').value;
      if (!password) {
        showAdminLogin('رمز مدیر را وارد کنید.');
        return;
      }
      if (!(await submitAdminLogin(password))) return;
      dashboardLoad = null;
      await loadAllData();
    });

    document.getElementById('adminRecoverOpen').addEventListener('click', () => {
      document.getElementById('adminRecover').hidden = false;
      document.getElementById('adminRecoverMessage').textContent = '';
    });

    document.getElementById('adminRecoverSend').addEventListener('click', async () => {
      const message = document.getElementById('adminRecoverMessage');
      message.textContent = 'در حال فرستادن کد…';
      try {
        const res = await fetch('/api/admin/recover/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const data = await res.json();
        message.textContent = data.message || 'کد فرستاده نشد.';
      } catch (e) {
        message.textContent = 'کد فرستاده نشد.';
      }
    });

    document.getElementById('adminRecover').addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.getElementById('adminRecoverMessage');
      const res = await fetch('/api/admin/recover/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: document.getElementById('adminRecoverCode').value,
          password: document.getElementById('adminRecoverPassword').value,
          again: document.getElementById('adminRecoverAgain').value
        })
      });
      const data = await res.json();
      if (!data.success) {
        message.textContent = data.message || 'رمز ذخیره نشد.';
        return;
      }
      const password = document.getElementById('adminRecoverPassword').value;
      document.getElementById('adminRecoverPassword').value = '';
      document.getElementById('adminRecoverAgain').value = '';
      document.getElementById('adminRecoverCode').value = '';
      document.getElementById('adminRecover').hidden = true;
      if (!(await submitAdminLogin(password))) return;
      dashboardLoad = null;
      await loadAllData();
    });

    async function logoutAdmin() {
      if (adminToken) {
        try {
          await fetch('/api/admin/logout', { method: 'POST', headers: adminHeaders() });
        } catch (e) {}
      }
      adminToken = '';
      sessionStorage.removeItem('paksho_admin_token');
      window.location.reload();
    }

    function adminHeaders() {
      return {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + adminToken
      };
    }

    let dashboardLoad = null;
    let adminLoadGeneration = 0;
    const dashboardLoaded = { stats: false, workers: false, orders: false };

    function dashboardLoadError(section, message) {
      document.getElementById(section + 'Message').textContent = message;
      if (section !== 'stats' && !dashboardLoaded[section]) {
        document.getElementById(section + 'List').replaceChildren();
      }
    }

    async function loadDashboardSection(section, url, render) {
      document.getElementById(section + 'Message').textContent = 'در حال بارگذاری…';
      const tokenUsed = adminToken;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(url, {
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tokenUsed },
          cache: 'no-store',
          signal: controller.signal
        });
        const data = await response.json();
        if (response.status === 401) {
          if (adminToken === tokenUsed) {
            clearAdminSession();
            showAdminLogin(data.message || 'نشست مدیر تمام شده. دوباره وارد شوید.');
          }
          throw new Error('login-required');
        }
        if (!response.ok || !data.success) throw new Error('load-failed');
        render(data);
        dashboardLoaded[section] = true;
        document.getElementById(section + 'Message').textContent = '';
      } catch (err) {
        if (err && err.message === 'login-required') throw err;
        dashboardLoadError(section, 'دریافت اطلاعات انجام نشد. با «بروزرسانی اطلاعات» دوباره تلاش کنید.' +
          (dashboardLoaded[section] ? ' اطلاعات قبلی نمایش داده می‌شود.' : ''));
      } finally {
        clearTimeout(timer);
      }
    }

    async function loadOtpReview() {
      const box = document.getElementById('otpReview');
      if (!box) return;
      try {
        const response = await fetch('/api/admin/otp-review', { headers: adminHeaders(), cache: 'no-store' });
        if (!response.ok) {
          box.hidden = true;
          return;
        }
        const data = await response.json();
        const items = Array.isArray(data.items) ? data.items : [];
        box.replaceChildren();
        if (!items.length) {
          box.hidden = true;
          return;
        }
        box.hidden = false;
        box.appendChild(adminElement('p', 'text-sm text-slate-300', 'کد ورود شماره‌های آزمایشی'));
        for (const item of items) {
          if (!item || typeof item.phone !== 'string' || typeof item.code !== 'string') continue;
          box.appendChild(adminElement('p', 'mt-2 font-bold', item.phone + ' : ' + item.code));
        }
      } catch {
        box.hidden = true;
      }
    }

    function renderStat(id, value) {
      const target = document.getElementById(id);
      if (value === 0) {
        target.replaceChildren(adminElement('span', 'admin-stat-zero', '۰'));
      } else {
        target.textContent = value;
      }
    }

    function renderRevenueStats(stats) {
      const label = document.getElementById('revenueLabel');
      const target = document.getElementById('totalRevenue');
      const singleUnit = stats.revenueUnit;
      label.textContent = singleUnit ? 'درآمد کل (' + singleUnit + ')' : 'درآمد کل (به تفکیک واحد)';
      const rows = singleUnit ? [[singleUnit, stats.totalRevenue]] : Object.entries(stats.revenueByUnit || {});
      if (rows.length === 0 || (singleUnit && Number(stats.totalRevenue) === 0)) {
        renderStat('totalRevenue', 0);
        return;
      }
      target.replaceChildren(...rows.map(([unit, amount]) => {
        const row = adminElement('span', 'admin-revenue-row block');
        const digits = Number(amount).toLocaleString('fa-IR');
        const number = adminElement('bdi', 'admin-revenue-value', digits);
        number.style.setProperty('--revenue-length', String(Math.max(1, digits.length)));
        row.append(number);
        if (!singleUnit) row.append(adminElement('span', 'admin-revenue-unit', unit));
        return row;
      }));
    }

    function loadAllData() {
      const generation = ++adminLoadGeneration;
      const refresh = document.getElementById('dashboardRefresh');
      if (refresh) refresh.disabled = true;
      dashboardLoad = (async () => {
        try {
          if (!(await ensureAdmin())) throw new Error('login-required');
          if (generation !== adminLoadGeneration) return;
          await Promise.all([
            loadDashboardSection('stats', '/api/admin/stats', (data) => {
              const s = data.stats;
              renderStat('totalOrders', s.totalOrders);
              renderStat('pendingWorkers', s.pendingWorkersCount);
              renderStat('totalWorkers', s.totalWorkers);
              renderRevenueStats(s);
            }),
            loadDashboardSection('workers', '/api/admin/users?role=WORKER', (data) => renderWorkers(data.users)),
            loadDashboardSection('orders', '/api/admin/orders', (data) => renderOrders(data.orders)),
          ]);
          if (generation !== adminLoadGeneration) return;
          void loadAdminTariff();
          void loadOtpReview();
        } catch (err) {
          if (generation !== adminLoadGeneration) return;
          if (err && err.message === 'login-required') {
            for (const section of ['stats', 'workers', 'orders']) {
              const message = document.getElementById(section + 'Message');
              if (message && message.textContent === 'در حال بارگذاری…') message.textContent = '';
              if (section !== 'stats' && !dashboardLoaded[section]) {
                const list = document.getElementById(section + 'List');
                if (list && list.textContent.includes('در حال بارگذاری')) list.replaceChildren();
              }
            }
          } else {
            for (const section of ['stats', 'workers', 'orders']) {
              dashboardLoadError(section, 'دریافت اطلاعات انجام نشد. با «بروزرسانی اطلاعات» دوباره تلاش کنید.');
            }
          }
        } finally {
          if (generation === adminLoadGeneration) {
            if (refresh) refresh.disabled = false;
            dashboardLoad = null;
          }
        }
      })();
      return dashboardLoad;
    }

    // All API values remain data: text nodes, validated image URLs and event closures.
    function adminElement(tag, className, text) {
      const element = document.createElement(tag);
      element.className = className;
      if (arguments.length === 3) element.textContent = String(text);
      return element;
    }

    function safeWorkerAvatar(value) {
      // جایگزین محلی: وابستگی به سرویس بیرونی نداریم و بدون اینترنت هم نمایش داده می‌شود.
      const fallback = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' fill='%23334155'/%3E%3Ccircle cx='24' cy='19' r='8' fill='%2394a3b8'/%3E%3Cpath d='M8 44c2-10 9-15 16-15s14 5 16 15z' fill='%2394a3b8'/%3E%3C/svg%3E";
      if (typeof value !== 'string' || !value.trim()) return fallback;
      const source = value.trim();
      // Do not reinterpret markup, control characters or backslashes as a URL.
      if (/[<>"']/.test(source) || source.includes(String.fromCharCode(92)) ||
          Array.from(source).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
        return fallback;
      }
      const rasterPrefixes = ['data:image/png;base64,', 'data:image/jpeg;base64,',
        'data:image/jpg;base64,', 'data:image/webp;base64,'];
      const prefix = rasterPrefixes.find(candidate => source.toLowerCase().startsWith(candidate));
      if (prefix) {
        const data = source.slice(prefix.length);
        return data.length % 4 === 0 && new RegExp('^[A-Za-z0-9+/]+={0,2}$').test(data)
          ? source : fallback;
      }
      try {
        const url = new URL(source, window.location.href);
        return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
          ? url.href : fallback;
      } catch {
        return fallback;
      }
    }

    const adminActions = new Set();

    function adminActionControls() {
      document.querySelectorAll('[data-admin-action]').forEach((button) => {
        button.disabled = adminActions.has(button.dataset.adminAction);
      });
    }

    async function runAdminStatusAction(section, key, url, status) {
      if (adminActions.has(key)) return;
      adminActions.add(key);
      adminActionControls();
      const message = document.getElementById(section + 'ActionMessage');
      message.textContent = 'در حال انجام عملیات…';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(url, {
          method: 'PUT', headers: adminHeaders(), body: JSON.stringify({ status }), signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
          message.textContent = data.message || 'عملیات انجام نشد. اطلاعات را بازخوانی و دوباره بررسی کنید.';
          return;
        }
        message.textContent = 'عملیات انجام شد. وضعیت فهرست در حال بازخوانی است.';
        if (dashboardLoad) await dashboardLoad;
        await loadAllData();
        message.textContent = 'عملیات انجام شد.';
      } catch {
        message.textContent = 'پاسخ دریافت نشد؛ نتیجه عملیات مشخص نیست. پیش از تلاش دوباره، اطلاعات را بازخوانی کنید.';
      } finally {
        clearTimeout(timer);
        adminActions.delete(key);
        adminActionControls();
      }
    }

    function workerDocumentControl(worker, kind, label, entry) {
      const panel = adminElement('div', 'flex flex-col gap-2 min-w-0');
      panel.setAttribute('data-worker-document', kind || '');
      const documentLabel = label || 'مدرک هویتی';
      const present = kind ? !!entry?.present : worker.hasIdDoc;
      const reviewLabel = entry?.review === 'APPROVED' ? 'تأیید شده' : entry?.review === 'REJECTED' ? 'رد شده' : 'در انتظار بررسی';
      const registeredText = documentLabel + (present ? (kind ? ': ' + reviewLabel : ' ثبت شده است.') : ' ثبت نشده است.');
      const openText = 'مشاهده ' + documentLabel;
      const status = adminElement('p', 'text-xs text-slate-400', registeredText);
      status.setAttribute('role', 'status');
      panel.append(status);
      if (!present) return panel;
      const button = adminElement('button', 'bg-sky-700 text-white text-xs px-3 py-2 rounded-xl', openText);
      button.type = 'button';
      const preview = adminElement('div', 'flex flex-col gap-2');
      let open = false;
      button.addEventListener('click', async () => {
        if (open) {
          open = false;
          preview.replaceChildren();
          button.textContent = openText;
          status.textContent = registeredText;
          return;
        }
        button.disabled = true;
        status.textContent = 'در حال دریافت مدرک…';
        const tokenUsed = adminToken;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const documentUrl = '/api/admin/workers/' + encodeURIComponent(worker.id) + (kind ? '/documents/' + encodeURIComponent(kind) : '/document');
          const response = await fetch(documentUrl, {
            headers: adminHeaders(), cache: 'no-store', signal: controller.signal,
          });
          if (!response.ok) {
            status.textContent = response.status === 401 ? 'نشست مدیر پایان یافته است؛ دوباره وارد شوید.' :
              response.status === 404 ? 'فایل مدرک هویتی یافت نشد.' : 'دریافت مدرک انجام نشد.';
            return;
          }
          const blob = await response.blob();
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type) || !blob.size || blob.size > 8 * 1024 * 1024) {
            status.textContent = 'فرمت یا حجم فایل مدرک معتبر نیست.';
            return;
          }
          if (!panel.isConnected || adminToken !== tokenUsed) return;
          const image = adminElement('img', 'w-full max-w-sm object-contain rounded-lg bg-white');
          image.alt = kind ? documentLabel : 'تصویر مدرک هویتی متخصص';
          const url = URL.createObjectURL(blob);
          image.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
          image.addEventListener('error', () => {
            URL.revokeObjectURL(url);
            preview.replaceChildren();
            open = false;
            button.textContent = openText;
            status.textContent = 'تصویر مدرک قابل نمایش نیست.';
          }, { once: true });
          image.src = url;
          preview.replaceChildren(image);
          if (kind && ['PENDING_VERIFICATION', 'REJECTED'].includes(worker.status)) {
            const reviewActions = adminElement('div', 'flex flex-wrap gap-2');
            for (const review of ['APPROVED', 'REJECTED']) {
              const action = adminElement('button', 'text-xs px-3 py-2 rounded-xl ' + (review === 'APPROVED' ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'), review === 'APPROVED' ? 'تأیید این مدرک' : 'رد این مدرک');
              action.type = 'button';
              action.addEventListener('click', async () => {
                for (const sibling of reviewActions.children) sibling.disabled = true;
                const reviewController = new AbortController();
                const reviewTimer = setTimeout(() => reviewController.abort(), 15000);
                try {
                  const result = await fetch(documentUrl + '/review', {
                    method: 'PUT', headers: adminHeaders(), signal: reviewController.signal,
                    body: JSON.stringify({ review, expectedRevision: entry.revision }),
                  });
                  const body = await result.json();
                  if (!panel.isConnected || adminToken !== tokenUsed) return;
                  if (!result.ok || !body.success) {
                    status.textContent = body.message || 'ثبت نتیجه بررسی انجام نشد.';
                    return;
                  }
                  await loadDashboardSection('workers', '/api/admin/users?role=WORKER', data => renderWorkers(data.users));
                } catch {
                  status.textContent = 'ثبت نتیجه بررسی انجام نشد؛ دوباره تلاش کنید.';
                } finally {
                  clearTimeout(reviewTimer);
                  for (const sibling of reviewActions.children) sibling.disabled = false;
                }
              });
              reviewActions.append(action);
            }
            reviewActions.hidden = true;
            image.addEventListener('load', () => { reviewActions.hidden = false; }, { once: true });
            preview.append(reviewActions);
          }
          open = true;
          button.textContent = 'بستن تصویر مدرک';
          status.textContent = kind ? registeredText : 'مدرک هویتی';
        } catch {
          status.textContent = 'دریافت مدرک انجام نشد؛ دوباره تلاش کنید.';
        } finally {
          clearTimeout(timer);
          button.disabled = false;
        }
      });
      panel.append(button, preview);
      return panel;
    }

    let allAdminWorkers = [];
    let workerView = 'all';

    function renderWorkers(workers) {
      allAdminWorkers = Array.isArray(workers) ? workers : [];
      const shownWorkers = workerView === 'verification'
        ? allAdminWorkers.filter((worker) => worker.status === 'PENDING_VERIFICATION')
        : allAdminWorkers;
      const container = document.getElementById('workersList');
      if (shownWorkers.length === 0) {
        container.replaceChildren(adminElement('p', 'text-xs text-slate-400', 'هیچ متخصصی ثبت‌نام نکرده است.'));
        return;
      }

      const rows = document.createDocumentFragment();
      for (const w of shownWorkers) {
        const card = adminElement('div', 'bg-slate-800 border ' +
          (w.status === 'PENDING_VERIFICATION' ? 'border-amber-500/50 bg-amber-950/10' : 'border-slate-700') +
          ' rounded-2xl p-4 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4');
        const identity = adminElement('div', 'flex items-center gap-3 min-w-0');
        const avatar = adminElement('img', 'w-12 h-12 rounded-full border-2 border-emerald-500 object-cover');
        avatar.src = safeWorkerAvatar(w.avatar);
        const details = adminElement('div', '');
        const heading = adminElement('div', 'flex items-center gap-2');
        heading.append(
          adminElement('span', 'font-bold text-white text-base', w.name || 'متخصص بدون نام'),
          adminElement('span', 'text-[10px] px-2 py-0.5 rounded-full font-bold ' + getStatusBadge(w.status), getStatusTitle(w.status))
        );
        details.append(
          heading,
          adminElement('p', 'text-xs text-slate-400 mt-1', 'تلفن: ' + w.phone + ' | کد ملی: ' + (w.nationalIdMasked || w.nationalId || 'ثبت نشده') + ' | شبا: ' + (w.bankShebaMasked || w.bankSheba || 'ثبت نشده')),
          adminElement('p', 'text-xs text-slate-400', 'آدرس: ' + (w.address || 'ثبت نشده')),
          w.workerCompliance ? adminElement('p', 'text-xs text-amber-200', 'قرارداد: ' + (w.workerCompliance.agreementAccepted ? ('نسخه ' + w.workerCompliance.agreementVersion + ' پذیرفته‌شده در ' + w.workerCompliance.agreementAcceptedAt) : 'تکمیل نشده') + ' | ضمانت: ' + (w.workerCompliance.guaranteeStatus || 'ثبت نشده') + ' | دریافت سفارش: ' + (w.workerCompliance.eligible ? 'مجاز' : 'غیرفعال')) : adminElement('p', 'text-xs text-amber-200', 'وضعیت قرارداد و ضمانت دریافت نشد.')
        );
        if (w.identityDocuments) {
          const documentLabels = { nationalId: 'تصویر کارت ملی', birthCertificate: 'کپی شناسنامه', criminalRecord: 'گواهی عدم سوءپیشینه' };
          for (const kind of Object.keys(documentLabels)) {
            details.append(workerDocumentControl(w, kind, documentLabels[kind], w.identityDocuments[kind]));
          }
          if (w.hasIdDoc && !w.identityDocuments.nationalId?.present) {
            details.append(workerDocumentControl(w, null, 'مدرک قبلی (نوع نامشخص)'));
          }
        } else {
          details.append(workerDocumentControl(w));
        }
        identity.append(avatar, details);
        const actions = adminElement('div', 'grid grid-cols-1 sm:grid-cols-2 gap-2 w-full md:w-auto md:min-w-[15rem]');
        const approve = !['APPROVED', 'ACTIVE'].includes(w.status);
        const button = adminElement('button',
          (approve ? 'bg-amber-700 hover:bg-amber-600' : 'bg-rose-700 hover:bg-rose-600') +
          ' text-white text-xs font-bold px-3 py-2 rounded-xl transition',
          approve ? 'تأیید مدارک هویتی' : 'مسدودسازی حساب');
        button.addEventListener('click', () => updateWorkerStatus(w.id, approve ? 'APPROVED' : 'BLOCKED'));
        button.setAttribute('data-action', 'worker-status');
        button.dataset.adminAction = 'worker:' + w.id;
        button.disabled = adminActions.has(button.dataset.adminAction);
        actions.append(button);
        if (w.status === 'APPROVED' || w.status === 'ACTIVE') {
          const complianceButton = adminElement('button', 'bg-sky-800 text-white text-xs px-3 py-2 rounded-xl', 'مشاهده قرارداد و ضمانت');
          complianceButton.type = 'button';
          complianceButton.addEventListener('click', () => { switchTab('workerCompliance'); void loadAdminWorkerCompliance(); });
          actions.append(complianceButton);
        }
        const bankReset = adminElement('button', 'bg-sky-700 text-white text-xs px-3 py-2 rounded-xl', 'بازنشانی رمز شبا');
        bankReset.type = 'button';
        bankReset.addEventListener('click', () => openWorkerBankReset(w, card));
        actions.append(bankReset);
        if (w.features && Object.prototype.hasOwnProperty.call(w.features, 'offers')) {
          const offersOn = w.features.offers !== false;
          const offersButton = adminElement('button', (offersOn ? 'bg-emerald-700' : 'bg-amber-700') + ' text-white text-xs px-3 py-2 rounded-xl',
            offersOn ? 'غیرفعال‌سازی قیمت پیشنهاد' : 'فعال‌سازی قیمت پیشنهاد');
          offersButton.type = 'button';
          offersButton.setAttribute('data-action', 'worker-offers-feature');
          offersButton.addEventListener('click', () => toggleWorkerFeature(w.id, 'offers', !offersOn));
          actions.append(offersButton);
        }
        if (w.features && Object.prototype.hasOwnProperty.call(w.features, 'patient_companion')) {
          const qualified = w.features.patient_companion === true;
          const qualButton = adminElement('button', (qualified ? 'bg-emerald-700' : 'bg-amber-700') + ' text-white text-xs px-3 py-2 rounded-xl',
            qualified ? 'لغو صلاحیت همراه مریض' : 'تأیید صلاحیت همراه مریض');
          qualButton.type = 'button';
          qualButton.setAttribute('data-action', 'worker-patient-companion');
          qualButton.addEventListener('click', () => toggleWorkerFeature(w.id, 'patient_companion', !qualified));
          actions.append(qualButton);
        }
        const manualTopup = adminElement('button', 'bg-sky-700 text-white text-xs px-3 py-2 rounded-xl', 'ثبت شارژ دستی');
        manualTopup.type = 'button';
        manualTopup.addEventListener('click', () => openWorkerManualTopup(w, card));
        actions.append(manualTopup);
        card.append(identity, actions);
        rows.append(card);
      }
      container.replaceChildren(rows);
    }

    function renderOrders(orders) {
      const container = document.getElementById('ordersList');
      if (!orders || orders.length === 0) {
        container.replaceChildren(adminElement('p', 'text-xs text-slate-400', 'هیچ سفارشی وجود ندارد.'));
        return;
      }

      const rows = document.createDocumentFragment();
      for (const o of orders) {
        const card = adminElement('div', 'bg-slate-800 border border-slate-700 rounded-2xl p-4 flex flex-col gap-4');
        const details = adminElement('div', 'admin-order-details');
        const heading = adminElement('div', 'admin-order-heading flex items-center gap-2');
        heading.append(
          adminElement('span', 'text-xs text-slate-400', 'کد پیگیری:'),
          adminElement('span', 'admin-order-code font-bold text-sky-400 font-mono', o.id),
          adminElement('span', 'font-bold text-white', o.serviceTitle),
          adminElement('span', 'text-[10px] px-2 py-0.5 rounded-full font-bold ' + getOrderStatusBadge(o.status), getOrderStatusTitle(o.status))
        );
        details.append(
          heading,
          adminElement('p', 'text-xs text-slate-400 mt-1', 'مشتری: ' + o.customerName + ' (' + o.customerPhone + ')'),
          adminElement('p', 'text-xs text-slate-400', 'آدرس: ' + o.address + ' | تاریخ: ' + (o.dateLabel || '—') + ' ساعت ' + o.time)
        );
        const method = o.paymentMethod === 'CASH' ? 'نقدی' : o.paymentMethod === 'ONLINE' ? 'اینترنتی' : 'نامشخص';
        const payment = o.paymentStatus === 'PAID' ? 'موفق و تایید شده' : o.paymentStatus === 'FAILED' ? 'ناموفق' : ['PENDING', 'UNPAID'].includes(o.paymentStatus) ? 'در انتظار پرداخت' : 'نامشخص';
        details.append(adminElement('p', 'text-xs text-slate-400', 'روش پرداخت: ' + method + ' | وضعیت پرداخت: ' + payment));
        if (o.cleanerName) {
          details.append(adminElement('p', 'text-xs text-emerald-400 mt-1', 'متخصص پذیرنده: ' + o.cleanerName));
        }
        const actions = adminElement('div', 'admin-order-actions flex flex-col gap-2');
        if (o.completion?.status === 'disputed') {
          details.append(adminElement('p','text-amber-300','اختلاف پایان کار — ساعات: '+(o.completion.actualHours ?? 'غیرساعتی')+' | مبلغ اعلام‌شده: '+o.completion.finalAmount));
          for (const approve of [true,false]) {
            const decision = adminElement('button','bg-sky-700 px-3 py-2 rounded',approve ? 'تأیید پایان کار و مبلغ' : 'رد درخواست پایان کار');
            decision.addEventListener('click',()=>decideAdminCompletion(o,approve,decision));actions.append(decision);
          }
        }
        if (o.status === 'CANCEL_REQUESTED') {
          const button = adminElement('button', 'bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold px-3 py-2 rounded-xl', 'تأیید لغو');
          button.addEventListener('click', () => confirmCustomerCancel(o.id));
          button.dataset.adminAction = 'order:' + o.id;
          button.disabled = adminActions.has(button.dataset.adminAction);
          actions.append(button);
        } else if (['PENDING', 'ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'IN_PROGRESS'].includes(o.status)) {
          const button = adminElement('button', 'bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold px-3 py-2 rounded-xl', 'لغو سفارش');
          button.addEventListener('click', () => cancelOrderAdmin(o.id));
          button.dataset.adminAction = 'order-cancel:' + o.id;
          button.disabled = adminActions.has(button.dataset.adminAction);
          actions.append(button);
        }
        const rawCurrency = (typeof o.pricing?.currencyUnit === 'string' && o.pricing.currencyUnit.trim()) || 'تومان';
        const currency = rawCurrency.toLowerCase() === 'toman' ? 'تومان' : ['rial', 'irr'].includes(rawCurrency.toLowerCase()) ? 'ریال' : rawCurrency;
        const completed = o.completion?.status === 'completed' && Number.isSafeInteger(o.completion.finalAmount);
        if (completed && Number.isFinite(o.completion.actualHours)) {
          details.append(adminElement('p', 'text-xs text-slate-400 mt-1', 'ساعات واقعی کار: ' + o.completion.actualHours.toLocaleString('fa-IR') + ' ساعت'));
        }
        const total = completed ? o.completion.finalAmount : (o.price || 0);
        actions.append(adminElement('div', 'admin-order-amount font-bold text-purple-400 text-sm', (completed ? 'مبلغ نهایی: ' : 'مبلغ رزرو: ') + total.toLocaleString('fa-IR') + ' ' + currency));
        card.append(details, actions);
        rows.append(card);
      }
      container.replaceChildren(rows);
    }

    function confirmCustomerCancel(orderId) {
      return runAdminStatusAction('orders', 'order:' + orderId,
        '/api/admin/orders/' + encodeURIComponent(orderId), 'CANCELLED');
    }

    function cancelOrderAdmin(orderId) {
      if (!window.confirm('این سفارش لغو شود؟ این کار قابل بازگشت نیست.')) return;
      return runAdminStatusAction('orders', 'order-cancel:' + orderId,
        '/api/admin/orders/' + encodeURIComponent(orderId), 'CANCELLED');
    }

    function getStatusBadge(status) {
      if (status === 'APPROVED' || status === 'ACTIVE') return 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30';
      if (status === 'PENDING_VERIFICATION') return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      if (status === 'BLOCKED' || status === 'REJECTED') return 'bg-rose-500/20 text-rose-400 border border-rose-500/30';
      return 'bg-slate-700 text-slate-400';
    }

    function getStatusTitle(status) {
      if (status === 'APPROVED' || status === 'ACTIVE') return 'هویت تأیید شده';
      if (status === 'PENDING_VERIFICATION') return 'در انتظار بررسی مدارک';
      if (status === 'BLOCKED') return 'مسدود شده';
      if (status === 'REJECTED') return 'رد شده';
      if (status === 'REGISTERED') return 'ثبت‌نام اولیه';
      return 'وضعیت نامشخص';
    }

    function getOrderStatusBadge(status) {
      if (status === 'ACCEPTED') return 'bg-emerald-500/20 text-emerald-400';
      if (status === 'PENDING') return 'bg-amber-500/20 text-amber-400';
      return 'bg-slate-700 text-slate-400';
    }

    function getOrderStatusTitle(status) {
      if (status === 'ACCEPTED') return 'پذیرفته‌شده';
      if (status === 'PENDING') return 'در انتظار متخصص';
      if (status === 'CONFIRMED') return 'تأیید شده';
      if (status === 'ASSIGNED') return 'تخصیص متخصص';
      if (status === 'IN_PROGRESS') return 'در حال انجام';
      if (status === 'COMPLETED') return 'انجام شده';
      if (status === 'CANCELLED') return 'لغو شده';
      if (status === 'CANCEL_REQUESTED') return 'درخواست لغو در حال بررسی';
      return 'وضعیت نامشخص';
    }

    function updateWorkerStatus(userId, status) {
      return runAdminStatusAction('workers', 'worker:' + userId,
        '/api/admin/users/' + encodeURIComponent(userId) + '/status', status);
    }

    function setWorkerView(mode) {
      workerView = mode;
      switchTab('workers');
      renderWorkers(allAdminWorkers);
      document.getElementById('tabWorkersBtn').className = mode === 'all'
        ? 'pb-3 border-b-2 border-sky-400 text-sky-400 text-xs whitespace-nowrap'
        : 'pb-3 border-b-2 border-transparent text-slate-400 hover:text-white text-xs whitespace-nowrap';
      document.getElementById('tabWorkerVerificationBtn').className = mode === 'verification'
        ? 'pb-3 border-b-2 border-sky-400 text-sky-400 text-xs whitespace-nowrap'
        : 'pb-3 border-b-2 border-transparent text-slate-400 hover:text-white text-xs whitespace-nowrap';
    }

    function showWorkerManagement() { setWorkerView('all'); }
    function showWorkerVerification() { setWorkerView('verification'); }

    function switchTab(tab) {
      for (const name of ['workers', 'workerCompliance', 'orders', 'tariffs', 'tiers', 'points', 'commission', 'offerPolicy', 'tierLock', 'services', 'completion', 'payment', 'areas', 'siteFeatures', 'discountCodes']) {
        const suffix = name[0].toUpperCase() + name.slice(1);
        const panel = document.getElementById('tab' + suffix);
        panel.hidden = name !== tab;
        panel.classList.toggle('hidden', name !== tab);
        document.getElementById('tab' + suffix + 'Btn').className = name === tab
          ? 'pb-3 border-b-2 border-sky-400 text-sky-400'
          : 'pb-3 border-b-2 border-transparent text-slate-400 hover:text-white';
      }
      const verificationButton = document.getElementById('tabWorkerVerificationBtn');
      if (verificationButton && tab !== 'workers') {
        verificationButton.className = 'pb-3 border-b-2 border-transparent text-slate-400 hover:text-white text-xs whitespace-nowrap';
      }
    }

    loadAllData();
  </script>
</body>
</html>
  `);
});

// ------------------- خطای پیش‌بینی‌نشده -------------------
// بدون این بخش، Express در حالت development متن خطا و مسیر فایل‌های سرور را برای کاربر می‌فرستد.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = Number(err && (err.status || err.statusCode));
  if (status === 413) {
    return res.status(413).json({ success: false, message: 'حجم اطلاعات ارسالی بیش از حد مجاز است.' });
  }
  if (status >= 400 && status < 500) {
    return res.status(status).json({ success: false, message: 'درخواست نامعتبر است. لطفاً دوباره تلاش کنید.' });
  }
  console.error('[Paksho] خطای پیش‌بینی‌نشده:', err);
  return res.status(500).json({ success: false, message: 'مشکلی پیش آمد. لطفاً دوباره تلاش کنید.' });
});

function listenHost(env = process.env) {
  const raw = env.PAKSHO_BIND_HOST;
  if (typeof raw !== 'string' || raw.trim() === '') return '0.0.0.0';
  const requested = raw.trim();
  if (requested === '127.0.0.1' || requested === 'localhost' || requested === '::1') return '127.0.0.1';
  if (requested === '0.0.0.0') return '0.0.0.0';
  const error = new Error('PAKSHO_BIND_HOST نامعتبر است.');
  error.code = 'INVALID_BIND_HOST';
  throw error;
}

if (require.main === module) {
  const { startCancelDueScheduler } = require('./cancelDueScheduler');
  startCancelDueScheduler(store);
  let host;
  try {
    host = listenHost();
  } catch {
    console.error('[Paksho] میزبان شنود نامعتبر است. سرور بالا نمی‌آید.');
    process.exit(1);
  }
  app.listen(PORT, host, () => {
    require('./orderStatusSms').startOrderSmsScheduler(store.orderStatusSms);
    console.log(`Paksho Secure Backend & Admin Dashboard running on http://${host}:${PORT}`);
  });
}

module.exports = { app, store, listenHost };
