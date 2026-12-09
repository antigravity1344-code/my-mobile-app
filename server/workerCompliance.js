'use strict';

const crypto = require('node:crypto');

const DEFAULT_AGREEMENT_TEMPLATE = `پیش‌نویس قرارداد همکاری ارائه خدمات در بستر پاک‌شو
نسخه: {{VERSION}}
مبلغ ضمانت حسن انجام تعهدات: {{GUARANTEE_AMOUNT}} {{GUARANTEE_CURRENCY}}

این متن، پیش‌نویس اولیه برای تنظیم همکاری میان بهره‌بردار سامانه پاک‌شو (که از این پس «شرکت» نامیده می‌شود) و شخص متخصص ثبت‌نام‌کننده (که از این پس «متخصص» نامیده می‌شود) است. مشخصات ثبتی و هویتی طرفین باید پیش از انتشار نهایی در پنل مدیریت تکمیل و بررسی شود. این پیش‌نویس به‌تنهایی جایگزین بررسی حقوقی و تعیین وضعیت قانونی رابطه طرفین نیست.

مشخصات طرف قرارداد که مدیر باید پیش از انتشار تکمیل کند:
نام کامل شخص حقوقی/بهره‌بردار: {{COMPANY_LEGAL_NAME}}
شناسه ملی یا شماره ثبت: {{COMPANY_REGISTRATION_ID}}
نشانی قانونی: {{COMPANY_ADDRESS}}
راه ارتباطی رسمی: {{COMPANY_CONTACT}}

ماده ۱ ـ موضوع همکاری
۱-۱. موضوع این قرارداد، معرفی و هماهنگی درخواست‌های خدماتی مشتریان از طریق سامانه پاک‌شو و انجام خدماتی است که متخصص با آگاهی از شرح کار، زمان، محل و مبلغ آن می‌پذیرد.
۱-۲. متخصص فقط مجاز به پذیرش خدماتی است که مهارت، صلاحیت و مدارک لازم برای انجام ایمن آن را دارد.
۱-۳. پذیرش هر سفارش به معنی تعهد به رعایت شرح خدمت، زمان توافق‌شده و ضوابط اعلام‌شده در سامانه است.

ماده ۲ ـ احراز هویت و اطلاعات
۲-۱. متخصص صحت اطلاعات هویتی، شماره تماس، نشانی، مهارت‌ها و مدارک ارائه‌شده را تأیید می‌کند و متعهد است تغییرات مهم را به‌روز کند.
۲-۲. شرکت می‌تواند برای بررسی هویت و صلاحیت، مدارک تکمیلی متناسب با نوع خدمت درخواست کند.
۲-۳. تأیید مدارک در سامانه به معنی تضمین مطلق صلاحیت حرفه‌ای یا تضمین نتیجه کار نیست.

ماده ۳ ـ تعهدات متخصص
۳-۱. متخصص متعهد است خدمات پذیرفته‌شده را با دقت متعارف حرفه‌ای، رعایت اصول ایمنی، احترام به مشتری و مطابق شرح سفارش انجام دهد.
۳-۲. متخصص باید پیش از شروع کار، هر مانع یا خطر قابل‌تشخیص را اعلام کند و بدون رضایت مشتری یا مجوز قانونی، از انجام کار خارج از شرح سفارش خودداری کند.
۳-۳. دریافت وجه خارج از مبلغ و روش توافق‌شده، واگذاری سفارش به شخص دیگر، ثبت اطلاعات خلاف واقع یا استفاده نامجاز از حساب ممنوع است.
۳-۴. متخصص باید از اموال، کلیدها، اطلاعات شخصی، تصاویر، نشانی و اطلاعات ورود مشتری محافظت کند و آن‌ها را فقط برای اجرای سفارش به کار ببرد.
۳-۵. متخصص موظف است هر حادثه، خسارت، شکایت یا وضعیت ناایمن مرتبط با سفارش را در اولین فرصت از مسیر پشتیبانی گزارش کند.

ماده ۴ ـ تعهدات شرکت و حدود سامانه
۴-۱. شرکت امکانات فنی ثبت‌نام، نمایش درخواست‌ها، ارتباط و ثبت سوابق را طبق قابلیت‌های فعال سامانه فراهم می‌کند.
۴-۲. شرکت اطلاعات مربوط به سفارش، کمیسیون، وضعیت حساب و تغییرات مؤثر این قرارداد را از طریق سامانه اعلام می‌کند.
۴-۳. شرکت متعهد به رسیدگی منصفانه به گزارش‌ها و شکایت‌های ثبت‌شده و نگهداری سوابق لازم در حدود قوانین و سیاست حریم خصوصی است.
۴-۴. سامانه به‌تنهایی کیفیت یا ایمنی عملکرد متخصص را تضمین نمی‌کند و هر ادعا درباره مسئولیت طرفین باید با توجه به قانون و شواهد همان رویداد بررسی شود.

ماده ۵ ـ مبلغ خدمات، کمیسیون و پرداخت
۵-۱. مبلغ هر سفارش بر اساس تعرفه معتبر، گزینه‌های انتخابی و توافق ثبت‌شده در سامانه تعیین می‌شود.
۵-۲. مطابق مدل پرداخت اعلام‌شده در زمان انتشار این نسخه، مشتری هزینه خدمت را مستقیم به متخصص می‌پردازد و کمیسیون شرکت طبق نرخ مصوب و اعلام‌شده در سامانه محاسبه می‌شود. مبنای محاسبه کمیسیون فقط دستمزد خدمت متخصص است؛ هزینه ابزار و سایر هزینه‌های مستقل از دستمزد، خارج از مبنای کمیسیون هستند.
۵-۳. هرگونه تغییر در دستمزد، نرخ یا مبنای کمیسیون و روش پرداخت باید پیش از اجرا به متخصص اعلام و در نسخه معتبر قرارداد یا تعرفه منتشرشده منعکس شود.
۵-۴. متخصص مسئول ثبت و نگهداری رسیدهای پرداخت و اعلام مغایرت‌های مالی از مسیر پشتیبانی است.

ماده ۶ ـ اطلاعات بانکی و تسویه
۶-۱. ثبت شماره شبا در مرحله ثبت‌نام و احراز هویت الزامی نیست.
۶-۲. هرگاه پرداخت یا تسویه از سوی شرکت به متخصص فراهم شود، ثبت و تأیید شماره شبای معتبر و متعلق به متخصص پیش از انجام همان تسویه الزامی خواهد بود.
۶-۳. متخصص مسئول صحت اطلاعات بانکی خود است و تغییر شماره شبا باید از مسیر امن و احراز هویت‌شده سامانه انجام شود.

ماده ۷ ـ ضمانت حسن انجام تعهدات
۷-۱. متخصص پس از پذیرش این قرارداد، یکی از روش‌های سفته کاغذی یا سفته الکترونیکی رسمی را مطابق امکانات اعلام‌شده انتخاب می‌کند.
۷-۲. مبلغ ضمانت در این نسخه: {{GUARANTEE_AMOUNT}} {{GUARANTEE_CURRENCY}} است. هر تغییر مبلغ یا شرایط ضمانت فقط با انتشار نسخه جدید قرارداد و اخذ پذیرش مجدد متخصص معتبر خواهد بود.
۷-۳. در روش کاغذی، تصویر سفته صرفاً برای بررسی اولیه دریافت می‌شود و جایگزین اصل سفته نیست. تأیید نهایی این روش منوط به تحویل اصل سفته به شرکت از طریق پست یا حضوری و ثبت رسید دریافت است.
۷-۴. در روش الکترونیکی، متخصص شناسه و اطلاعات سفته صادرشده از مسیر رسمی را ثبت می‌کند. تأیید نهایی فقط پس از بررسی اصالت در مرجع رسمی و ثبت مرجع/شواهد بررسی توسط مدیر مجاز انجام می‌شود. ثبت شناسه به‌تنهایی به معنی تأیید اصالت نیست.
۷-۵. سفته صرفاً در حدود تعهدات مشخص، خسارت مستند و شرایط قانونی قابل اعمال است. ارائه سفته به‌تنهایی مجوز وصول خودکار، مطالبه مبلغ نامستند یا استفاده خارج از موضوع ضمانت نیست.
۷-۶. شرکت باید دریافت سفته کاغذی یا تأیید سفته الکترونیکی را با شناسه رسید و تاریخ ثبت کند. پس از خاتمه همکاری و تسویه تعهدات، وضعیت استرداد یا آزادسازی ضمانت باید ثبت و به متخصص اعلام شود.
۷-۷. شرایط دقیق مطالبه و وصول، اعتراض، نگهداری و مستندات لازم: {{GUARANTEE_ENFORCEMENT_TERMS}}
۷-۸. شرایط، مهلت و روش استرداد یا آزادسازی سفته پس از خاتمه همکاری: {{GUARANTEE_RETURN_TERMS}}

ماده ۸ ـ خسارت، شکایت و رسیدگی
۸-۱. ادعای خسارت باید با شرح واقعه، زمان، سفارش مرتبط و مدارک قابل بررسی ثبت شود.
۸-۲. هیچ‌یک از طرفین صرف ادعا را دلیل قطعی مسئولیت طرف دیگر تلقی نمی‌کند. مسئولیت و میزان خسارت بر پایه شواهد، توافق معتبر و قوانین لازم‌الاجرا تعیین می‌شود.
۸-۳. شرکت می‌تواند تا پایان بررسی، دسترسی به سفارش‌های جدید را در حدود ضوابط منتشرشده و با ثبت علت محدود کند؛ حقوق قانونی طرفین محفوظ است.

ماده ۹ ـ محرمانگی و داده‌های شخصی
۹-۱. متخصص متعهد است اطلاعات مشتری و شرکت را محرمانه نگه دارد و از انتشار، کپی یا استفاده خارج از اجرای سفارش خودداری کند.
۹-۲. نگهداری و پردازش مدارک هویتی و ضمانت باید فقط برای اهداف اعلام‌شده، با دسترسی محدود و مطابق سیاست حریم خصوصی و قوانین مربوط انجام شود.

ماده ۱۰ ـ تعلیق و خاتمه همکاری
۱۰-۱. هر طرف می‌تواند درخواست خاتمه همکاری را از مسیر اعلام‌شده ثبت کند؛ سفارش‌های پذیرفته‌شده و تعهدات مالی یا خسارت‌های در حال رسیدگی باید تعیین تکلیف شوند.
۱۰-۲. شرکت می‌تواند در صورت تخلف مستند، خطر ایمنی یا دستور مرجع صالح، دسترسی به سفارش‌های جدید را موقتاً محدود کند و دلیل و مسیر اعتراض را اعلام کند.
۱۰-۳. خاتمه همکاری به‌تنهایی موجب ضبط ضمانت نیست. وضعیت سفته باید پس از بررسی تعهدات و تسویه نهایی، با ثبت رسید استرداد یا آزادسازی تعیین شود.

ماده ۱۱ ـ پذیرش الکترونیکی و نسخه قرارداد
۱۱-۱. متخصص با انتخاب گزینه پذیرش و ثبت آن پس از مشاهده متن کامل، نسخه و زمان پذیرش در سامانه را تأیید می‌کند.
۱۱-۲. سوابق نسخه‌های منتشرشده و پذیرش‌های ثبت‌شده برای پیگیری و ممیزی نگهداری می‌شود.
۱۱-۳. تغییر مؤثر قرارداد با انتشار نسخه جدید و اخذ پذیرش مجدد اعمال می‌شود؛ نسخه پذیرفته‌شده قبلی برای سوابق حفظ خواهد شد.

ماده ۱۲ ـ حل اختلاف و مقررات حاکم
۱۲-۱. طرفین ابتدا برای حل اختلاف از مسیر پشتیبانی و مذاکره مستند اقدام می‌کنند؛ این امر مانع مراجعه به مراجع صالح قانونی نیست.
۱۲-۲. قانون و مرجع صالح رسیدگی مطابق قوانین لازم‌الاجرای جمهوری اسلامی ایران تعیین می‌شود.
۱۲-۳. مواردی که در این پیش‌نویس تعیین نشده‌اند، باید پیش از انتشار نهایی توسط مدیر تکمیل و بررسی حقوقی شوند.

پذیرش متخصص
نام متخصص: در حساب کاربری ثبت‌شده
شماره همراه: در حساب کاربری ثبت‌شده
نسخه قرارداد: {{VERSION}}
زمان پذیرش: به‌صورت خودکار و غیرقابل ویرایش در سامانه ثبت می‌شود.

یادداشت تکمیل: مدیر باید پیش از انتشار، مشخصات طرفین، شرایط ضمانت، مهلت‌ها و روش رسیدگی را تکمیل کند. فقط نسخه‌ای که از پنل مدیریت منتشر شده و متخصص همان نسخه را به‌صورت الکترونیکی پذیرفته است، مبنای همکاری در سامانه خواهد بود.`;

const ACTIVE_GUARANTEE_STATUSES = new Set([
  'PENDING_REVIEW', 'PRELIMINARY_APPROVED', 'IN_TRANSIT', 'PENDING_VERIFICATION',
  'ORIGINAL_RECEIVED', 'VERIFIED',
]);
// «دریافت اصل» یا «استعلام رسمی» به‌تنهایی تأیید نهایی نیست؛ فقط ثبت تصمیم نهایی مدیر ضمانت را فعال می‌کند.
const APPROVED_GUARANTEE_STATUSES = new Set(['APPROVED']);
const CURRENCIES = new Set(['تومان', 'ریال']);
const sha256 = value => crypto.createHash('sha256').update(value, 'utf8').digest('hex');
const nowIso = () => new Date().toISOString();

function createWorkerCompliance({ database, transaction }) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS worker_compliance_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      guaranteeAmount INTEGER CHECK (guaranteeAmount IS NULL OR guaranteeAmount > 0),
      currencyUnit TEXT NOT NULL DEFAULT 'تومان' CHECK (currencyUnit IN ('تومان','ریال')),
      version INTEGER NOT NULL DEFAULT 0,
      updatedAt TEXT NOT NULL,
      updatedBy TEXT NOT NULL DEFAULT '',
      ownerApprovedAt TEXT,
      ownerApprovedBy TEXT,
      ownerApprovalNote TEXT NOT NULL DEFAULT ''
    );
    INSERT OR IGNORE INTO worker_compliance_settings (id, guaranteeAmount, currencyUnit, version, updatedAt, updatedBy)
      VALUES (1, NULL, 'تومان', 0, '', '');
    CREATE TABLE IF NOT EXISTS worker_agreement_versions (
      version INTEGER PRIMARY KEY,
      revision INTEGER NOT NULL CHECK (revision > 0),
      status TEXT NOT NULL CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
      templateContent TEXT NOT NULL,
      publishedContent TEXT,
      contentHash TEXT,
      guaranteeAmount INTEGER,
      currencyUnit TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      publishedAt TEXT,
      publishedBy TEXT,
      legalReviewedAt TEXT,
      legalReviewedBy TEXT,
      ownerApprovedAt TEXT,
      ownerApprovedBy TEXT,
      approvalNote TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS worker_agreement_one_draft
      ON worker_agreement_versions(status) WHERE status = 'DRAFT';
    CREATE INDEX IF NOT EXISTS worker_agreement_history
      ON worker_agreement_versions(status, version DESC);
    CREATE TABLE IF NOT EXISTS worker_agreement_acceptances (
      id TEXT PRIMARY KEY,
      workerId TEXT NOT NULL,
      version INTEGER NOT NULL,
      contentHash TEXT NOT NULL,
      acceptedAt TEXT NOT NULL,
      UNIQUE(workerId, version),
      FOREIGN KEY(version) REFERENCES worker_agreement_versions(version)
    );
    CREATE TABLE IF NOT EXISTS worker_guarantees (
      id TEXT PRIMARY KEY,
      workerId TEXT NOT NULL,
      method TEXT NOT NULL CHECK (method IN ('PAPER','ELECTRONIC')),
      status TEXT NOT NULL CHECK (status IN ('PENDING_REVIEW','PRELIMINARY_APPROVED','IN_TRANSIT','PENDING_VERIFICATION','ORIGINAL_RECEIVED','VERIFIED','REJECTED','RETURNED')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      currencyUnit TEXT NOT NULL CHECK (currencyUnit IN ('تومان','ریال')),
      documentId TEXT,
      deliveryMethod TEXT CHECK (deliveryMethod IS NULL OR deliveryMethod IN ('POST','IN_PERSON')),
      trackingCode TEXT,
      electronicProvider TEXT,
      electronicReference TEXT,
      verificationReference TEXT,
      verifiedOnOfficialPlatform INTEGER NOT NULL DEFAULT 0 CHECK (verifiedOnOfficialPlatform IN (0,1)),
      reviewNote TEXT,
      receiptNumber TEXT,
      submittedAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      reviewedAt TEXT,
      reviewedBy TEXT,
      originalReceivedAt TEXT,
      returnedAt TEXT,
      returnedNote TEXT,
      receiptNote TEXT,
      verificationSource TEXT,
      verificationAt TEXT,
      verificationBy TEXT,
      approvedAt TEXT,
      approvedBy TEXT
    );
    CREATE INDEX IF NOT EXISTS worker_guarantees_by_worker
      ON worker_guarantees(workerId, submittedAt DESC);
    CREATE INDEX IF NOT EXISTS worker_guarantees_by_status
      ON worker_guarantees(status, submittedAt DESC);
    CREATE TABLE IF NOT EXISTS worker_compliance_events (
      id TEXT PRIMARY KEY,
      workerId TEXT NOT NULL,
      guaranteeId TEXT,
      actorRole TEXT NOT NULL CHECK (actorRole IN ('WORKER','ADMIN','SYSTEM')),
      actorId TEXT NOT NULL,
      action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL,
      detailsJson TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS worker_compliance_events_by_worker
      ON worker_compliance_events(workerId, createdAt DESC);
    CREATE TABLE IF NOT EXISTS worker_compliance_enrollments (
      workerId TEXT PRIMARY KEY,
      enrolledAt TEXT NOT NULL,
      enrolledBy TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS worker_agreement_download_tokens (
      tokenHash TEXT PRIMARY KEY,
      workerId TEXT NOT NULL,
      version INTEGER NOT NULL,
      expiresAt INTEGER NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY(version) REFERENCES worker_agreement_versions(version)
    );
    CREATE INDEX IF NOT EXISTS worker_agreement_download_expiry
      ON worker_agreement_download_tokens(expiresAt);
    CREATE TABLE IF NOT EXISTS worker_compliance_settings_audit (
      id TEXT PRIMARY KEY,
      amount INTEGER,
      currencyUnit TEXT,
      ownerApproved INTEGER NOT NULL CHECK(ownerApproved IN (0,1)),
      actorId TEXT NOT NULL,
      approvalNote TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL,
      createdAt TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS worker_compliance_settings_audit_no_update
      BEFORE UPDATE ON worker_compliance_settings_audit
      BEGIN SELECT RAISE(ABORT, 'compliance settings audit is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_compliance_settings_audit_no_delete
      BEFORE DELETE ON worker_compliance_settings_audit
      BEGIN SELECT RAISE(ABORT, 'compliance settings audit is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_compliance_enrollments_no_update
      BEFORE UPDATE ON worker_compliance_enrollments
      BEGIN SELECT RAISE(ABORT, 'compliance enrollment is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_compliance_enrollments_no_delete
      BEFORE DELETE ON worker_compliance_enrollments
      BEGIN SELECT RAISE(ABORT, 'compliance enrollment is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_agreement_versions_no_delete
      BEFORE DELETE ON worker_agreement_versions
      BEGIN SELECT RAISE(ABORT, 'agreement versions are retained'); END;
    CREATE TRIGGER IF NOT EXISTS worker_agreement_acceptances_no_update
      BEFORE UPDATE ON worker_agreement_acceptances
      BEGIN SELECT RAISE(ABORT, 'agreement acceptance is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_agreement_acceptances_no_delete
      BEFORE DELETE ON worker_agreement_acceptances
      BEGIN SELECT RAISE(ABORT, 'agreement acceptance is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_compliance_events_no_update
      BEFORE UPDATE ON worker_compliance_events
      BEGIN SELECT RAISE(ABORT, 'compliance audit is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS worker_compliance_events_no_delete
      BEFORE DELETE ON worker_compliance_events
      BEGIN SELECT RAISE(ABORT, 'compliance audit is immutable'); END;
  `);

  const ensureColumn = (table, column, definition) => {
    const columns = database.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some(item => item.name === column)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  ensureColumn('worker_compliance_settings', 'ownerApprovedAt', 'TEXT');
  ensureColumn('worker_compliance_settings', 'ownerApprovedBy', 'TEXT');
  ensureColumn('worker_compliance_settings', 'ownerApprovalNote', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('worker_agreement_versions', 'legalReviewedAt', 'TEXT');
  ensureColumn('worker_agreement_versions', 'legalReviewedBy', 'TEXT');
  ensureColumn('worker_agreement_versions', 'ownerApprovedAt', 'TEXT');
  ensureColumn('worker_agreement_versions', 'ownerApprovedBy', 'TEXT');
  ensureColumn('worker_agreement_versions', 'approvalNote', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('worker_guarantees', 'receiptNote', 'TEXT');
  ensureColumn('worker_guarantees', 'verificationSource', 'TEXT');
  ensureColumn('worker_guarantees', 'verificationAt', 'TEXT');
  ensureColumn('worker_guarantees', 'verificationBy', 'TEXT');
  ensureColumn('worker_guarantees', 'approvedAt', 'TEXT');
  ensureColumn('worker_guarantees', 'approvedBy', 'TEXT');
  database.exec(`CREATE TRIGGER IF NOT EXISTS worker_agreement_versions_published_immutable
    BEFORE UPDATE ON worker_agreement_versions
    WHEN OLD.status IN ('PUBLISHED','ARCHIVED') AND (
      NEW.revision <> OLD.revision OR NEW.templateContent <> OLD.templateContent OR
      COALESCE(NEW.publishedContent,'') <> COALESCE(OLD.publishedContent,'') OR
      COALESCE(NEW.contentHash,'') <> COALESCE(OLD.contentHash,'') OR
      COALESCE(NEW.guaranteeAmount,-1) <> COALESCE(OLD.guaranteeAmount,-1) OR
      COALESCE(NEW.currencyUnit,'') <> COALESCE(OLD.currencyUnit,'') OR
      COALESCE(NEW.createdAt,'') <> COALESCE(OLD.createdAt,'') OR
      COALESCE(NEW.publishedAt,'') <> COALESCE(OLD.publishedAt,'') OR
      COALESCE(NEW.publishedBy,'') <> COALESCE(OLD.publishedBy,'') OR
      COALESCE(NEW.legalReviewedAt,'') <> COALESCE(OLD.legalReviewedAt,'') OR
      COALESCE(NEW.legalReviewedBy,'') <> COALESCE(OLD.legalReviewedBy,'') OR
      COALESCE(NEW.ownerApprovedAt,'') <> COALESCE(OLD.ownerApprovedAt,'') OR
      COALESCE(NEW.ownerApprovedBy,'') <> COALESCE(OLD.ownerApprovedBy,'') OR
      COALESCE(NEW.approvalNote,'') <> COALESCE(OLD.approvalNote,'')
    )
    BEGIN SELECT RAISE(ABORT, 'published agreement version is immutable'); END;`);

  if (!database.prepare("SELECT version FROM worker_agreement_versions WHERE status='DRAFT'").get()) {
    const time = nowIso();
    database.prepare(`INSERT INTO worker_agreement_versions
      (version,revision,status,templateContent,createdAt,updatedAt)
      VALUES (1,1,'DRAFT',?,?,?)`).run(DEFAULT_AGREEMENT_TEMPLATE, time, time);
  }

  const settingsStmt = database.prepare('SELECT * FROM worker_compliance_settings WHERE id=1');
  const draftStmt = database.prepare("SELECT * FROM worker_agreement_versions WHERE status='DRAFT'");
  const currentStmt = database.prepare("SELECT * FROM worker_agreement_versions WHERE status='PUBLISHED' ORDER BY version DESC LIMIT 1");
  const agreementVersionStmt = database.prepare("SELECT * FROM worker_agreement_versions WHERE version=? AND status IN ('PUBLISHED','ARCHIVED')");
  const guaranteeStmt = database.prepare('SELECT * FROM worker_guarantees WHERE workerId=? ORDER BY submittedAt DESC, rowid DESC LIMIT 1');
  const guaranteeByIdStmt = database.prepare('SELECT * FROM worker_guarantees WHERE id=? AND workerId=?');
  const acceptanceStmt = database.prepare('SELECT * FROM worker_agreement_acceptances WHERE workerId=? AND version=?');
  const latestAcceptanceStmt = database.prepare(`SELECT a.version,a.contentHash,a.acceptedAt,v.publishedContent,v.publishedAt,v.guaranteeAmount,v.currencyUnit
    FROM worker_agreement_acceptances a JOIN worker_agreement_versions v ON v.version=a.version
    WHERE a.workerId=? ORDER BY a.acceptedAt DESC,a.version DESC LIMIT 1`);
  const enrollmentStmt = database.prepare('SELECT * FROM worker_compliance_enrollments WHERE workerId=?');
  const enrollmentInsert = database.prepare('INSERT OR IGNORE INTO worker_compliance_enrollments (workerId,enrolledAt,enrolledBy) VALUES (?,?,?)');
  const settingsAuditInsert = database.prepare(`INSERT INTO worker_compliance_settings_audit
    (id,amount,currencyUnit,ownerApproved,actorId,approvalNote,version,createdAt) VALUES (?,?,?,?,?,?,?,?)`);
  const downloadTokenInsert = database.prepare(`INSERT INTO worker_agreement_download_tokens (tokenHash,workerId,version,expiresAt,createdAt) VALUES (?,?,?,?,?)`);
  const downloadTokenSelect = database.prepare('SELECT * FROM worker_agreement_download_tokens WHERE tokenHash=?');
  const downloadTokenDelete = database.prepare('DELETE FROM worker_agreement_download_tokens WHERE tokenHash=?');
  const expiredDownloadTokensDelete = database.prepare('DELETE FROM worker_agreement_download_tokens WHERE expiresAt<=?');
  const eventInsert = database.prepare(`INSERT INTO worker_compliance_events
    (id,workerId,guaranteeId,actorRole,actorId,action,note,createdAt,detailsJson)
    VALUES (?,?,?,?,?,?,?,?,?)`);

  function recordEvent({ workerId, guaranteeId = null, actorRole, actorId, action, note = '', details = {} }) {
    eventInsert.run(crypto.randomUUID(), workerId, guaranteeId, actorRole, String(actorId || '').slice(0, 120),
      action, String(note || '').slice(0, 1000), nowIso(), JSON.stringify(details));
  }

  function settingsView() {
    const row = settingsStmt.get();
    const ownerApproved = Boolean(row.ownerApprovedAt && row.ownerApprovedBy);
    return {
      guaranteeAmount: row.guaranteeAmount == null ? null : row.guaranteeAmount,
      currencyUnit: row.currencyUnit,
      version: row.version,
      ownerApproved,
      ownerApprovedAt: row.ownerApprovedAt || null,
      ownerApprovedBy: row.ownerApprovedBy || null,
      ownerApprovalNote: row.ownerApprovalNote || '',
      configured: Number.isSafeInteger(row.guaranteeAmount) && row.guaranteeAmount > 0 && CURRENCIES.has(row.currencyUnit) && ownerApproved,
      updatedAt: row.updatedAt || null,
    };
  }

  function enrollWorker(workerId, actorId) {
    const id = String(workerId || '').trim();
    const actor = String(actorId || 'system').slice(0, 120);
    if (!id) return { code: 'invalid' };
    const enrolledAt = nowIso();
    const result = enrollmentInsert.run(id, enrolledAt, actor);
    if (result.changes) recordEvent({
      workerId: id, actorRole: 'ADMIN', actorId: actor, action: 'COMPLIANCE_ENROLLED',
      note: 'متخصص پس از تأیید مدارک وارد فرایند قرارداد و ضمانت شد.', details: { enrolledAt },
    });
    const row = enrollmentStmt.get(id);
    return { code: 'ok', enrolled: Boolean(row), created: result.changes > 0, enrolledAt: row?.enrolledAt || enrolledAt };
  }

  function saveSettings(input, actorId) {
    const ownerApproved = input?.ownerApproved === true;
    const approvalNote = typeof input?.ownerApprovalNote === 'string' ? input.ownerApprovalNote.trim() : '';
    if (!input || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0
      || !Number.isSafeInteger(input.guaranteeAmount) || input.guaranteeAmount < 1 || input.guaranteeAmount > 1000000000000
      || !CURRENCIES.has(input.currencyUnit) || typeof input.ownerApproved !== 'boolean'
      || (ownerApproved && approvalNote.length < 5) || approvalNote.length > 500) return { code: 'invalid' };
    return transaction(() => {
      const before = settingsStmt.get();
      if (before.version !== input.expectedVersion) return { code: 'stale', settings: settingsView() };
      const updatedAt = nowIso();
      const actor = String(actorId || '').slice(0, 120);
      database.prepare(`UPDATE worker_compliance_settings SET guaranteeAmount=?,currencyUnit=?,version=version+1,updatedAt=?,updatedBy=?,ownerApprovedAt=?,ownerApprovedBy=?,ownerApprovalNote=? WHERE id=1`)
        .run(input.guaranteeAmount, input.currencyUnit, updatedAt, actor,
          ownerApproved ? updatedAt : null, ownerApproved ? actor : null, approvalNote);
      settingsAuditInsert.run(crypto.randomUUID(), input.guaranteeAmount, input.currencyUnit,
        ownerApproved ? 1 : 0, actor, approvalNote, before.version + 1, updatedAt);
      return { code: 'ok', settings: settingsView() };
    });
  }

  function readAgreementAdmin() {
    const draft = draftStmt.get();
    const current = currentStmt.get();
    const versions = database.prepare(`SELECT version,revision,status,contentHash,guaranteeAmount,currencyUnit,createdAt,updatedAt,publishedAt,publishedBy,
      legalReviewedAt,legalReviewedBy,ownerApprovedAt,ownerApprovedBy,approvalNote
      FROM worker_agreement_versions ORDER BY version DESC LIMIT 30`).all();
    return {
      draft: draft ? { version: draft.version, revision: draft.revision, content: draft.templateContent, updatedAt: draft.updatedAt } : null,
      current: current ? {
        version: current.version, content: current.publishedContent, contentHash: current.contentHash,
        guaranteeAmount: current.guaranteeAmount, currencyUnit: current.currencyUnit, publishedAt: current.publishedAt,
        legalReviewedAt: current.legalReviewedAt || null, legalReviewedBy: current.legalReviewedBy || null,
        ownerApprovedAt: current.ownerApprovedAt || null, ownerApprovedBy: current.ownerApprovedBy || null,
        approvalNote: current.approvalNote || '',
      } : null,
      versions,
      templateForNext: draft?.templateContent || database.prepare('SELECT templateContent FROM worker_agreement_versions ORDER BY version DESC LIMIT 1').get()?.templateContent || DEFAULT_AGREEMENT_TEMPLATE,
      settings: settingsView(),
    };
  }

  function saveDraft(input, actorId) {
    const content = typeof input?.content === 'string' ? input.content.trim() : '';
    if (content.length < 500 || content.length > 50000
      || !Number.isSafeInteger(input?.expectedRevision) || input.expectedRevision < 0) return { code: 'invalid' };
    return transaction(() => {
      const draft = draftStmt.get();
      const time = nowIso();
      if (draft) {
        if (draft.revision !== input.expectedRevision) return { code: 'stale', draft: { version: draft.version, revision: draft.revision } };
        database.prepare("UPDATE worker_agreement_versions SET templateContent=?,revision=revision+1,updatedAt=? WHERE version=? AND revision=? AND status='DRAFT'")
          .run(content, time, draft.version, draft.revision);
        return { code: 'ok', draft: { version: draft.version, revision: draft.revision + 1, content, updatedAt: time } };
      }
      if (input.expectedRevision !== 0) return { code: 'stale' };
      const version = database.prepare('SELECT COALESCE(MAX(version),0)+1 AS next FROM worker_agreement_versions').get().next;
      database.prepare(`INSERT INTO worker_agreement_versions
        (version,revision,status,templateContent,createdAt,updatedAt)
        VALUES (?,1,'DRAFT',?,?,?)`).run(version, content, time, time);
      return { code: 'ok', draft: { version, revision: 1, content, updatedAt: time } };
    });
  }

  function renderTemplate(template, version, settings) {
    return template
      .split('{{VERSION}}').join(String(version))
      .split('{{GUARANTEE_AMOUNT}}').join(settings.guaranteeAmount.toLocaleString('en-US'))
      .split('{{GUARANTEE_CURRENCY}}').join(settings.currencyUnit);
  }

  function publishDraft(input, actorId) {
    const legalReviewed = input?.legalReviewed === true;
    const ownerApproved = input?.ownerApproved === true;
    const approvalNote = typeof input?.approvalNote === 'string' ? input.approvalNote.trim() : '';
    if (!Number.isSafeInteger(input?.expectedRevision) || input.expectedRevision < 1
      || !legalReviewed || !ownerApproved || approvalNote.length < 5 || approvalNote.length > 500) return { code: 'approval-required' };
    return transaction(() => {
      const draft = draftStmt.get();
      const settings = settingsView();
      if (!draft || draft.revision !== input.expectedRevision) return { code: 'stale' };
      if (!settings.configured) return { code: 'guarantee-amount-required' };
      if (draft.templateContent.length < 500 || draft.templateContent.length > 50000) return { code: 'invalid' };
      const publishedContent = renderTemplate(draft.templateContent, draft.version, settings);
      if (publishedContent.includes('{{')) return { code: 'unresolved-template' };
      const publishedAt = nowIso();
      const actor = String(actorId || '').slice(0, 120);
      database.prepare("UPDATE worker_agreement_versions SET status='ARCHIVED' WHERE status='PUBLISHED'").run();
      database.prepare(`UPDATE worker_agreement_versions SET status='PUBLISHED',publishedContent=?,contentHash=?,guaranteeAmount=?,currencyUnit=?,publishedAt=?,publishedBy=?,
        legalReviewedAt=?,legalReviewedBy=?,ownerApprovedAt=?,ownerApprovedBy=?,approvalNote=?
        WHERE version=? AND revision=? AND status='DRAFT'`)
        .run(publishedContent, sha256(publishedContent), settings.guaranteeAmount, settings.currencyUnit, publishedAt, actor,
          publishedAt, actor, publishedAt, actor, approvalNote, draft.version, draft.revision);
      return { code: 'ok', current: currentAgreement() };
    });
  }

  function getAgreementVersion(version) {
    if (!Number.isSafeInteger(version) || version < 1) return null;
    const row = agreementVersionStmt.get(version);
    if (!row) return null;
    return { version: row.version, revision: row.revision, status: row.status,
      content: row.publishedContent, contentHash: row.contentHash,
      guaranteeAmount: row.guaranteeAmount, currencyUnit: row.currencyUnit,
      createdAt: row.createdAt, updatedAt: row.updatedAt, publishedAt: row.publishedAt, publishedBy: row.publishedBy,
      legalReviewedAt: row.legalReviewedAt || null, ownerApprovedAt: row.ownerApprovedAt || null,
      approvalNote: row.approvalNote || '' };
  }

  function issueAcceptedDownloadToken(workerId) {
    if (!workerId) return { code: 'invalid' };
    const accepted = latestAcceptanceStmt.get(workerId);
    if (!accepted || typeof accepted.publishedContent !== 'string') return { code: 'missing' };
    const token = crypto.randomBytes(32).toString('base64url');
    const createdAt = Date.now();
    const expiresAt = createdAt + 60_000;
    transaction(() => {
      expiredDownloadTokensDelete.run(createdAt);
      downloadTokenInsert.run(sha256(token), workerId, accepted.version, expiresAt, nowIso());
    });
    return { code: 'ok', token, version: accepted.version, expiresAt };
  }

  function consumeAcceptedDownloadToken(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
    const tokenHash = sha256(token);
    return transaction(() => {
      const row = downloadTokenSelect.get(tokenHash);
      if (!row) return null;
      downloadTokenDelete.run(tokenHash);
      if (row.expiresAt <= Date.now()) return null;
      const agreement = agreementVersionStmt.get(row.version);
      if (!agreement || typeof agreement.publishedContent !== 'string') return null;
      return { workerId: row.workerId, version: row.version, content: agreement.publishedContent, contentHash: agreement.contentHash };
    });
  }

  function currentAgreement() {
    const row = currentStmt.get();
    return row ? {
      version: row.version, content: row.publishedContent, contentHash: row.contentHash,
      guaranteeAmount: row.guaranteeAmount, currencyUnit: row.currencyUnit, publishedAt: row.publishedAt,
      legalReviewedAt: row.legalReviewedAt || null, ownerApprovedAt: row.ownerApprovedAt || null,
    } : null;
  }

  function acceptedFor(workerId, agreement = currentAgreement()) {
    if (!agreement) return null;
    const accepted = acceptanceStmt.get(workerId, agreement.version);
    return accepted && accepted.contentHash === agreement.contentHash ? accepted : null;
  }

  function latestGuarantee(workerId) {
    const row = guaranteeStmt.get(workerId);
    if (!row) return null;
    const status = row.status === 'RETURNED' ? 'RETURNED' : row.approvedAt ? 'APPROVED' : row.status;
    return {
      id: row.id, method: row.method, status, amount: row.amount, currencyUnit: row.currencyUnit,
      deliveryMethod: row.deliveryMethod, trackingCode: row.trackingCode,
      electronicProvider: row.electronicProvider, electronicReference: row.electronicReference,
      verificationReference: row.verificationReference, verificationSource: row.verificationSource || null,
      verificationAt: row.verificationAt || null, verificationBy: row.verificationBy || null,
      verifiedOnOfficialPlatform: Boolean(row.verifiedOnOfficialPlatform), reviewNote: row.reviewNote,
      receiptNumber: row.receiptNumber, receiptNote: row.receiptNote || null,
      submittedAt: row.submittedAt, updatedAt: row.updatedAt,
      originalReceivedAt: row.originalReceivedAt, approvedAt: row.approvedAt || null,
      approvedBy: row.approvedBy || null, returnedAt: row.returnedAt, returnedNote: row.returnedNote || null,
    };
  }

  function workerView(workerId) {
    const agreement = currentAgreement();
    const accepted = acceptedFor(workerId, agreement);
    const lastAcceptance = latestAcceptanceStmt.get(workerId);
    const enrolledRow = enrollmentStmt.get(workerId);
    const enrolled = Boolean(enrolledRow);
    const guarantee = latestGuarantee(workerId);
    const settings = settingsView();
    const agreementMatchesSettings = !!agreement && settings.configured
      && agreement.guaranteeAmount === settings.guaranteeAmount && agreement.currencyUnit === settings.currencyUnit;
    const agreementAccepted = !!accepted && agreementMatchesSettings;
    const acceptedAgreement = lastAcceptance ? {
      version: lastAcceptance.version, content: lastAcceptance.publishedContent,
      contentHash: lastAcceptance.contentHash, acceptedAt: lastAcceptance.acceptedAt,
      publishedAt: lastAcceptance.publishedAt,
    } : null;
    const requiresAgreementAcceptance = Boolean((agreement && !agreementAccepted) || (enrolled && !agreement));
    const requiresGuarantee = enrolled;
    const guaranteeApproved = requiresGuarantee && !!guarantee && guarantee.status === 'APPROVED'
      && !!guarantee.approvedAt && guarantee.amount === agreement?.guaranteeAmount
      && guarantee.currencyUnit === agreement?.currencyUnit;
    const eligible = !requiresAgreementAcceptance && (!requiresGuarantee || guaranteeApproved);
    return {
      enrolled, enrolledAt: enrolledRow?.enrolledAt || null,
      agreement: agreement ? { ...agreement, accepted: agreementAccepted, acceptedAt: accepted?.acceptedAt || null } : null,
      acceptedAgreement,
      agreementAvailable: !!agreement,
      agreementAccepted,
      agreementMatchesSettings,
      requiresAgreementAcceptance,
      requiresGuarantee,
      settings: { guaranteeAmount: settings.guaranteeAmount, currencyUnit: settings.currencyUnit, configured: settings.configured, ownerApproved: settings.ownerApproved },
      guarantee,
      guaranteeApproved,
      eligible,
    };
  }

  function acceptAgreement(workerId, input) {
    if (!workerId || !Number.isSafeInteger(input?.version) || typeof input?.contentHash !== 'string'
      || !/^[a-f0-9]{64}$/.test(input.contentHash) || input.accepted !== true) return { code: 'invalid' };
    return transaction(() => {
      const agreement = currentAgreement();
      const settings = settingsView();
      if (!agreement || !settings.configured || agreement.guaranteeAmount !== settings.guaranteeAmount
        || agreement.currencyUnit !== settings.currencyUnit) return { code: 'agreement-unavailable' };
      if (agreement.version !== input.version || agreement.contentHash !== input.contentHash) return { code: 'stale' };
      const prior = acceptanceStmt.get(workerId, agreement.version);
      if (prior) return { code: prior.contentHash === agreement.contentHash ? 'duplicate' : 'conflict', acceptedAt: prior.acceptedAt };
      const acceptedAt = nowIso();
      database.prepare(`INSERT INTO worker_agreement_acceptances (id,workerId,version,contentHash,acceptedAt)
        VALUES (?,?,?,?,?)`).run(crypto.randomUUID(), workerId, agreement.version, agreement.contentHash, acceptedAt);
      recordEvent({ workerId, actorRole: 'WORKER', actorId: workerId, action: 'AGREEMENT_ACCEPTED', note: 'پذیرش نسخه ' + agreement.version });
      return { code: 'ok', acceptedAt, version: agreement.version };
    });
  }

  function ensureSubmissionAllowed(workerId) {
    const view = workerView(workerId);
    if (!view.requiresGuarantee) return { code: 'not-required' };
    if (!view.agreementAvailable || !view.settings.configured || !view.agreementMatchesSettings) return { code: 'agreement-unavailable' };
    if (!view.agreementAccepted) return { code: 'agreement-required' };
    const latest = guaranteeStmt.get(workerId);
    if (latest && ACTIVE_GUARANTEE_STATUSES.has(latest.status)
      && latest.amount === view.agreement.guaranteeAmount && latest.currencyUnit === view.agreement.currencyUnit) {
      return { code: 'already-pending', guarantee: latestGuarantee(workerId) };
    }
    return { code: 'ok', agreement: view.agreement };
  }

  function createPaperGuarantee(workerId, input) {
    if (!workerId || typeof input?.documentId !== 'string' || !/^wd_[0-9a-f]{32}$/.test(input.documentId)
      || !['POST', 'IN_PERSON'].includes(input.deliveryMethod)
      || (input.trackingCode != null && (typeof input.trackingCode !== 'string' || input.trackingCode.trim().length > 80))) return { code: 'invalid' };
    return transaction(() => {
      const allowed = ensureSubmissionAllowed(workerId);
      if (allowed.code !== 'ok') return allowed;
      const time = nowIso(), id = crypto.randomUUID();
      const trackingCode = String(input.trackingCode || '').trim();
      database.prepare(`INSERT INTO worker_guarantees
        (id,workerId,method,status,amount,currencyUnit,documentId,deliveryMethod,trackingCode,submittedAt,updatedAt)
        VALUES (?,?,'PAPER','PENDING_REVIEW',?,?,?,?,?,?,?)`)
        .run(id, workerId, allowed.agreement.guaranteeAmount, allowed.agreement.currencyUnit, input.documentId,
          input.deliveryMethod, trackingCode || null, time, time);
      recordEvent({ workerId, guaranteeId: id, actorRole: 'WORKER', actorId: workerId, action: 'PAPER_GUARANTEE_SUBMITTED',
        note: input.deliveryMethod === 'POST' ? 'تصویر سفته برای بررسی اولیه ارسال شد؛ اصل سفته هنوز دریافت نشده است.' : 'تصویر سفته برای بررسی اولیه ارسال شد؛ تحویل حضوری اصل سفته لازم است.' });
      return { code: 'ok', guarantee: latestGuarantee(workerId) };
    });
  }

  function createElectronicGuarantee(workerId, input) {
    const provider = typeof input?.provider === 'string' ? input.provider.trim().slice(0, 100) : '';
    const reference = typeof input?.referenceId === 'string' ? input.referenceId.trim().slice(0, 160) : '';
    if (!workerId || provider.length < 2 || reference.length < 4) return { code: 'invalid' };
    return transaction(() => {
      const allowed = ensureSubmissionAllowed(workerId);
      if (allowed.code !== 'ok') return allowed;
      const time = nowIso(), id = crypto.randomUUID();
      database.prepare(`INSERT INTO worker_guarantees
        (id,workerId,method,status,amount,currencyUnit,electronicProvider,electronicReference,submittedAt,updatedAt)
        VALUES (?,?,'ELECTRONIC','PENDING_VERIFICATION',?,?,?,?,?,?)`)
        .run(id, workerId, allowed.agreement.guaranteeAmount, allowed.agreement.currencyUnit, provider, reference, time, time);
      recordEvent({ workerId, guaranteeId: id, actorRole: 'WORKER', actorId: workerId, action: 'ELECTRONIC_GUARANTEE_SUBMITTED',
        note: 'اطلاعات سفته الکترونیکی برای بررسی دستی در مرجع رسمی ارسال شد.' });
      return { code: 'ok', guarantee: latestGuarantee(workerId) };
    });
  }

  function updateTracking(workerId, input) {
    if (!workerId || typeof input?.trackingCode !== 'string' || input.trackingCode.trim().length < 5
      || input.trackingCode.trim().length > 80 || typeof input.expectedUpdatedAt !== 'string' || !input.expectedUpdatedAt) return { code: 'invalid' };
    return transaction(() => {
      const row = guaranteeStmt.get(workerId);
      if (!row || row.method !== 'PAPER' || row.deliveryMethod !== 'POST'
        || !['PRELIMINARY_APPROVED', 'IN_TRANSIT'].includes(row.status)) return { code: 'not-allowed' };
      if (input.expectedUpdatedAt !== row.updatedAt) return { code: 'stale' };
      const previousTime = Date.parse(row.updatedAt || '');
      const updated = new Date(Math.max(Date.now(), Number.isFinite(previousTime) ? previousTime + 1 : 0)).toISOString();
      const result = database.prepare(`UPDATE worker_guarantees SET trackingCode=?,status='IN_TRANSIT',updatedAt=?
        WHERE id=? AND workerId=? AND updatedAt=?`).run(input.trackingCode.trim(), updated, row.id, workerId, input.expectedUpdatedAt);
      if (!result.changes) return { code: 'stale' };
      recordEvent({ workerId, guaranteeId: row.id, actorRole: 'WORKER', actorId: workerId,
        action: 'PAPER_TRACKING_UPDATED', note: 'کد رهگیری پستی ثبت شد.' });
      return { code: 'ok', guarantee: latestGuarantee(workerId) };
    });
  }

  function listGuarantees() {
    return database.prepare(`SELECT id,workerId,method,status,amount,currencyUnit,deliveryMethod,trackingCode,
      electronicProvider,electronicReference,verificationReference,verificationSource,verificationAt,verificationBy,
      verifiedOnOfficialPlatform,reviewNote,receiptNumber,receiptNote,submittedAt,updatedAt,reviewedAt,reviewedBy,
      originalReceivedAt,approvedAt,approvedBy,returnedAt,returnedNote,documentId
      FROM worker_guarantees ORDER BY submittedAt DESC,rowid DESC LIMIT 500`).all().map(({ documentId, ...row }) => ({
        ...row,
        status: row.status === 'RETURNED' ? 'RETURNED' : row.approvedAt ? 'APPROVED' : row.status,
        verifiedOnOfficialPlatform: Boolean(row.verifiedOnOfficialPlatform),
        hasDocument: !!documentId,
      }));
  }

  function getGuaranteeDocumentId(workerId, guaranteeId) {
    const row = guaranteeByIdStmt.get(guaranteeId, workerId);
    return row && row.method === 'PAPER' ? row.documentId : null;
  }

  function decideGuarantee(workerId, guaranteeId, input, adminActor) {
    if (!workerId || !guaranteeId || typeof input?.decision !== 'string') return { code: 'invalid' };
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 1000) : '';
    const actor = String(adminActor || '').slice(0, 120);
    return transaction(() => {
      const row = guaranteeByIdStmt.get(guaranteeId, workerId);
      if (!row) return { code: 'missing' };
      const time = nowIso();
      let status = row.status;
      let receiptNumber = row.receiptNumber;
      let receiptNote = row.receiptNote;
      let verificationReference = row.verificationReference;
      let verificationSource = row.verificationSource;
      let verificationAt = row.verificationAt;
      let verificationBy = row.verificationBy;
      let verified = row.verifiedOnOfficialPlatform;
      let approvedAt = row.approvedAt;
      let approvedBy = row.approvedBy;
      let originalReceivedAt = row.originalReceivedAt;
      let returnedAt = row.returnedAt;
      let returnedNote = row.returnedNote;

      if (input.decision === 'REJECTED') {
        if (!['PENDING_REVIEW', 'PRELIMINARY_APPROVED', 'IN_TRANSIT', 'PENDING_VERIFICATION', 'ORIGINAL_RECEIVED', 'VERIFIED'].includes(row.status)
          || row.approvedAt || note.length < 4) return { code: 'invalid-transition' };
        status = 'REJECTED';
      } else if (input.decision === 'PRELIMINARY_APPROVED') {
        if (row.method !== 'PAPER' || row.status !== 'PENDING_REVIEW' || !row.documentId || row.approvedAt) return { code: 'invalid-transition' };
        status = row.deliveryMethod === 'POST' && row.trackingCode ? 'IN_TRANSIT' : 'PRELIMINARY_APPROVED';
      } else if (input.decision === 'ORIGINAL_RECEIVED') {
        if (row.method !== 'PAPER' || !['PRELIMINARY_APPROVED', 'IN_TRANSIT'].includes(row.status) || row.approvedAt || note.length < 4) return { code: 'invalid-transition' };
        status = 'ORIGINAL_RECEIVED';
        originalReceivedAt = time;
        receiptNumber = 'PKS-' + new Date(time).toISOString().slice(0, 10).replace(/-/g, '') + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        receiptNote = note;
      } else if (input.decision === 'VERIFIED') {
        const source = typeof input.verificationSource === 'string' ? input.verificationSource.trim().slice(0, 120) : '';
        if (row.method !== 'ELECTRONIC' || row.status !== 'PENDING_VERIFICATION' || input.verifiedOnOfficialPlatform !== true
          || source.length < 3 || typeof input.verificationReference !== 'string'
          || input.verificationReference.trim().length < 4 || note.length < 4) return { code: 'official-verification-required' };
        status = 'VERIFIED';
        verified = 1;
        verificationSource = source;
        verificationReference = input.verificationReference.trim().slice(0, 160);
        verificationAt = time;
        verificationBy = actor;
      } else if (input.decision === 'APPROVED') {
        const paperReady = row.method === 'PAPER' && row.status === 'ORIGINAL_RECEIVED' && Boolean(row.originalReceivedAt);
        const electronicReady = row.method === 'ELECTRONIC' && row.status === 'VERIFIED'
          && Boolean(row.verifiedOnOfficialPlatform) && Boolean(row.verificationAt) && Boolean(row.verificationSource) && Boolean(row.verificationReference);
        if (row.approvedAt || (!paperReady && !electronicReady) || note.length < 4) return { code: 'invalid-transition' };
        approvedAt = time;
        approvedBy = actor;
      } else if (input.decision === 'RETURNED') {
        if (!row.approvedAt || !['ORIGINAL_RECEIVED', 'VERIFIED'].includes(row.status) || note.length < 4) return { code: 'invalid-transition' };
        status = 'RETURNED';
        returnedAt = time;
        returnedNote = note;
      } else return { code: 'invalid' };

      const update = database.prepare(`UPDATE worker_guarantees SET status=?,verificationReference=?,verificationSource=?,
        verificationAt=?,verificationBy=?,verifiedOnOfficialPlatform=?,approvedAt=?,approvedBy=?,reviewNote=?,
        receiptNumber=?,receiptNote=?,updatedAt=?,reviewedAt=?,reviewedBy=?,originalReceivedAt=?,returnedAt=?,returnedNote=?
        WHERE id=? AND workerId=? AND status=? AND COALESCE(approvedAt,'')=COALESCE(?,'')`);
      const result = update.run(status, verificationReference, verificationSource, verificationAt, verificationBy, verified,
        approvedAt, approvedBy, note || row.reviewNote, receiptNumber, receiptNote, time, time, actor,
        originalReceivedAt, returnedAt, returnedNote, guaranteeId, workerId, row.status, row.approvedAt);
      if (!result.changes) return { code: 'stale' };
      const details = input.decision === 'VERIFIED'
        ? { verificationMode: 'MANUAL_OFFICIAL_SOURCE', verificationSource, verificationReference }
        : input.decision === 'ORIGINAL_RECEIVED' ? { receiptNumber }
          : input.decision === 'APPROVED' ? { method: row.method, receiptNumber, verificationSource, verificationReference }
            : {};
      recordEvent({ workerId, guaranteeId, actorRole: 'ADMIN', actorId: actor, action: input.decision, note, details });
      return { code: 'ok', guarantee: latestGuarantee(workerId) };
    });
  }

  function isEligible(workerId) {
    return workerView(workerId).eligible;
  }

  function auditForWorker(workerId) {
    return database.prepare(`SELECT actorRole,action,note,createdAt,detailsJson FROM worker_compliance_events
      WHERE workerId=? ORDER BY createdAt DESC,rowid DESC LIMIT 100`).all(workerId).map(row => ({
      actorRole: row.actorRole, action: row.action, note: row.note, createdAt: row.createdAt,
      details: JSON.parse(row.detailsJson || '{}'),
    }));
  }

  return {
    settingsView, saveSettings, readAgreementAdmin, getAgreementVersion, saveDraft, publishDraft, currentAgreement,
    enrollWorker, workerView, acceptAgreement, issueAcceptedDownloadToken, consumeAcceptedDownloadToken,
    createPaperGuarantee, createElectronicGuarantee, updateTracking,
    listGuarantees, getGuaranteeDocumentId, decideGuarantee, isEligible, auditForWorker,
  };
}

module.exports = { createWorkerCompliance, DEFAULT_AGREEMENT_TEMPLATE, ACTIVE_GUARANTEE_STATUSES, APPROVED_GUARANTEE_STATUSES };
