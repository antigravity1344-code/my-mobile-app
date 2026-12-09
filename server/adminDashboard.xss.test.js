const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

// Test fixtures are isolated from the application's database and credentials.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-admin-xss-'));
process.env.NODE_ENV = 'test';
process.env.PAKSHO_DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.PAKSHO_SQLITE_PATH = path.join(tmp, 'paksho.sqlite');
process.env.PAKSHO_WORKER_DOC_DIR = path.join(tmp, 'worker-docs');
process.env.PAKSHO_ADMIN_PASSWORD = 'paksho-admin-xss-test-only';

const { app, store } = require('./index');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlSIAAAAASUVORK5CYII=';
const TEXT_ATTACK = '<img src="/__missing_xss_image" onerror="window.__xssHits.push(\'image\')"><svg onload="window.__xssHits.push(\'svg\')"></svg>';
let server;
let browser;
let origin;
let adminToken;

function worker(overrides = {}) {
  return {
    id: 'WORKER-TEST', phone: '09120000101', role: 'WORKER', status: 'PENDING_VERIFICATION',
    isProfileComplete: true, name: 'متخصص آزمایشی', nationalId: '1098765432',
    bankSheba: 'IR120000000000000000000000', address: 'تهران، کوچه ۵',
    avatar: '/test-avatar.png', createdAt: '2026-10-11T08:00:00.000Z', ...overrides,
  };
}

test('manual topup admin form persists receipt, handles lost response and rejects duplicate without double credit', async () => {
  const w = worker({id:'WORKER-MANUAL',phone:'09120000986',status:'APPROVED'});
  store.createUser(w);
  await withPage(async (page) => {
    await page.evaluate(row => renderWorkers([row]),w);
    await page.locator('#tabWorkersBtn').click();
    await page.getByRole('button',{name:'ثبت شارژ دستی',exact:true}).click();
    const panel=page.locator('[data-manual-topup]');
    await panel.locator('[name=amount]').fill('150000');
    await panel.locator('[name=paidOn]').fill('۱۴۰۵/۰۸/۰۳');
    await panel.locator('[name=trackingNumber]').fill('987654321');
    await panel.locator('[name=note]').fill('تطبیق واریز آزمایشی');
    // Server commits but client loses the response: retain form and safely retry same reference.
    await page.route('**/wallet/manual-topups',async route=>{
      if(route.request().method()!=='POST') return route.continue();
      await route.fetch(); await route.abort('failed');
    },{times:1});
    await panel.getByRole('button',{name:'تأیید و ثبت شارژ',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-manual-topup] [role=status]').textContent.includes('اطلاعات فرم محفوظ'));
    assert.equal(await panel.locator('[name=trackingNumber]').inputValue(),'987654321');
    await panel.getByRole('button',{name:'بازخوانی رسیدهای ثبت‌شده'}).click();
    await page.waitForFunction(()=>document.querySelector('[data-manual-topup] pre').textContent.includes('987654321'));
    assert.match(await panel.locator('pre').textContent(), /۱۴۰۵\/۰۸\/۰۳/);
    await panel.getByRole('button',{name:'تأیید و ثبت شارژ',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-manual-topup] [role=status]').textContent.includes('قبلاً ثبت'));
    assert.equal(store.workerWallet.read(w.id).balances[0].balance,150000);
    assert.equal(store.paymentSettings.listManualTopups(w.id).length,1);
    await panel.locator('[name=trackingNumber]').fill('987654322');
    await panel.getByRole('button',{name:'تأیید و ثبت شارژ',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-manual-topup] [role=status]').textContent.startsWith('شارژ ثبت شد'));
    assert.equal(await panel.locator('[name=amount]').inputValue(),'');
    assert.equal(store.workerWallet.read(w.id).balances[0].balance,300000);
  });
});

function order(overrides = {}) {
  return {
    id: 'ORDER-TEST', customerId: 'CUSTOMER-TEST', customerName: 'مشتری آزمایشی',
    customerPhone: '09120000102', serviceTitle: 'نظافت منزل', address: 'تهران، پلاک ۱۲',
    date: '۲۰ مهر', dateLabel: 'دوشنبه ۲۰ مهر ۱۴۰۵', time: 'صبح', cleanerName: 'متخصص پذیرنده', price: 800000,
    status: 'PENDING', createdAt: '2026-10-11T08:00:00.000Z', ...overrides,
  };
}

before(async () => {
  server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  const login = await fetch(origin + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: process.env.PAKSHO_ADMIN_PASSWORD }),
  });
  assert.equal(login.status, 200);
  adminToken = (await login.json()).token;
  assert.ok(adminToken);
  browser = await chromium.launch({
    executablePath: process.env.PAKSHO_TEST_CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true,
    // Explicit opt-out is only for isolated CI containers without a usable browser sandbox.
    // Missing browsers and launch failures fail the tests; they are never silently skipped.
    chromiumSandbox: process.env.PAKSHO_TEST_CHROMIUM_SANDBOX !== '0',
  });
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function withPage(run) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    // CDN styles, remote images and any injected outbound request cannot leave this test.
    if (url.origin !== origin) return route.abort('blockedbyclient');
    if (url.pathname === '/test-avatar.png') {
      return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG, 'base64') });
    }
    if (url.pathname === '/__missing_xss_image') return route.fulfill({ status: 404, body: '' });
    return route.continue();
  });
  await context.addInitScript((token) => {
    sessionStorage.setItem('paksho_admin_token', token);
    window.__xssHits = [];
  }, adminToken);
  try {
    await page.goto(origin + '/admin');
    await page.waitForFunction(() => typeof renderWorkers === 'function' && typeof renderOrders === 'function');
    await page.waitForFunction(() => document.getElementById('ordersList').textContent.indexOf('در حال بارگذاری') === -1);
    await run(page);
    assert.deepEqual(errors, [], 'the dashboard must not raise browser script errors');
  } finally {
    await context.close();
  }
}

async function assertSafeMarkup(page, listId) {
  // Error/load events are asynchronous in a real browser, including images in injected HTML.
  await page.waitForTimeout(80);
  assert.deepEqual(await page.evaluate(() => window.__xssHits), [], 'injected code must never execute');
  assert.equal(await page.locator('#' + listId + ' [onerror], #' + listId + ' [onload]').count(), 0);
  assert.equal(await page.locator('#' + listId + ' svg, #' + listId + ' script, #' + listId + ' iframe').count(), 0);
}

test('dashboard load failures preserve prior data, release refresh and allow retry', () => withPage(async page => {
  await page.evaluate(() => loadAllData());
  const previous = await page.locator('#workersList').textContent();
  await page.route('**/api/admin/users?role=WORKER', route => route.fulfill({ json: { success: false } }));
  await page.route('**/api/admin/orders', route => route.abort('failed'));
  await page.locator('#dashboardRefresh').click();
  await page.waitForFunction(() => !document.getElementById('dashboardRefresh').disabled);
  assert.match(await page.locator('#workersMessage').textContent(), /دریافت اطلاعات انجام نشد/);
  assert.match(await page.locator('#ordersMessage').textContent(), /دریافت اطلاعات انجام نشد/);
  assert.match(await page.locator('#workersMessage').textContent(), /اطلاعات قبلی/);
  assert.equal(await page.locator('#workersList').textContent(), previous);
  assert.equal(await page.locator('#statsMessage').textContent(), '');
  await page.unroute('**/api/admin/users?role=WORKER');
  await page.unroute('**/api/admin/orders');
  await page.locator('#dashboardRefresh').click();
  await page.waitForFunction(() => !document.getElementById('dashboardRefresh').disabled);
  assert.equal(await page.locator('#workersMessage').textContent(), '');
  assert.equal(await page.locator('#ordersMessage').textContent(), '');
}));

test('initial load failures end loading without claiming an empty list', () => withPage(async page => {
  await page.route('**/api/admin/users?role=WORKER', route => route.fulfill({ status: 503, json: { success: false } }));
  await page.route('**/api/admin/orders', route => route.fulfill({ json: { success: false } }));
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('dashboardRefresh').disabled);
  for (const section of ['workers', 'orders']) {
    assert.match(await page.locator('#' + section + 'Message').textContent(), /دریافت اطلاعات انجام نشد/);
    assert.equal(await page.locator('#' + section + 'List').textContent(), '');
  }
}));

test('status actions report rejected and lost responses and prevent duplicate requests', async t => {
  for (const kind of ['worker', 'order']) await t.test(kind, () => withPage(async page => {
    await page.evaluate(() => loadAllData());
    const section = kind === 'worker' ? 'workers' : 'orders';
    const id = 'QA-STATUS-' + kind;
    const url = origin + (kind === 'worker' ? '/api/admin/users/' + id + '/status' : '/api/admin/orders/' + id);
    await page.evaluate(({ kind, w, o }) => kind === 'worker' ? renderWorkers([w]) : renderOrders([o]), {
      kind, w: worker({ id }), o: order({ id, status: 'CANCEL_REQUESTED' }),
    });
    await page.locator('#tab' + (kind === 'worker' ? 'Workers' : 'Orders') + 'Btn').click();
    let release;
    const delayed = new Promise(resolve => { release = resolve; });
    const calls = [];
    await page.route(url, async route => {
      calls.push({ method: route.request().method(), body: route.request().postDataJSON() });
      await delayed;
      await route.fulfill({ json: { success: false } });
    });
    await page.evaluate(({ kind, id }) => {
      const action = () => kind === 'worker' ? updateWorkerStatus(id, 'APPROVED') : confirmCustomerCancel(id);
      window.__statusAttempt = action();
      action();
    }, { kind, id });
    const button = page.locator('#' + section + 'List [data-admin-action]');
    assert.equal(await button.isDisabled(), true);
    await page.waitForFunction(section => document.getElementById(section + 'ActionMessage').textContent.includes('در حال'), section);
    release();
    await page.evaluate(() => window.__statusAttempt);
    assert.deepEqual(calls, [{ method: 'PUT', body: { status: kind === 'worker' ? 'APPROVED' : 'CANCELLED' } }]);
    assert.match(await page.locator('#' + section + 'ActionMessage').textContent(), /عملیات انجام نشد/);
    assert.equal(await button.isDisabled(), false);
    await page.unroute(url);
    await page.route(url, route => route.abort('failed'));
    await button.click();
    await page.waitForFunction(section => document.getElementById(section + 'ActionMessage').textContent.includes('نتیجه عملیات مشخص نیست'), section);
    assert.equal(await button.isDisabled(), false);
  }));
});

test('worker status labels distinguish blocked, rejected, registered and unknown accounts', () => withPage(async page => {
  await page.evaluate(() => loadAllData());
  for (const [status, label] of Object.entries({
    BLOCKED: 'مسدود شده', REJECTED: 'رد شده', REGISTERED: 'ثبت‌نام اولیه',
    PENDING_VERIFICATION: 'در انتظار بررسی مدارک', APPROVED: '\u0647\u0648\u06cc\u062a \u062a\u0623\u06cc\u06cc\u062f \u0634\u062f\u0647', ACTIVE: '\u0647\u0648\u06cc\u062a \u062a\u0623\u06cc\u06cc\u062f \u0634\u062f\u0647',
    UNRECOGNIZED: 'وضعیت نامشخص',
  })) {
    await page.evaluate(row => renderWorkers([row]), worker({ status }));
    assert.ok((await page.locator('#workersList').textContent()).includes(label), `status ${status} missing label ${label}`);
    assert.equal(await page.locator('#workersList [data-action=worker-status]').textContent(),
      status === 'APPROVED' || status === 'ACTIVE' ? '\u0645\u0633\u062f\u0648\u062f\u0633\u0627\u0632\u06cc \u062d\u0633\u0627\u0628' : '\u062a\u0623\u06cc\u06cc\u062f \u0645\u062f\u0627\u0631\u06a9 \u0647\u0648\u06cc\u062a\u06cc');
  }
}));

test('order amount uses the order currency unit and falls back to toman for legacy orders', async () => {
  await withPage(async (page) => {
    await page.evaluate((rows) => renderOrders(rows), [
      order({ id: 'ORDER-RIAL', pricing: { currencyUnit: 'ریال' } }),
      order({ id: 'ORDER-LEGACY' }),
      order({ id: 'ORDER-EVIL', pricing: { currencyUnit: TEXT_ATTACK } }),
    ]);
    await assertSafeMarkup(page, 'ordersList');
    const text = await page.locator('#ordersList').textContent();
    assert.equal(text.includes('۸۰۰٬۰۰۰ ریال'), true);
    assert.equal(text.includes('۸۰۰٬۰۰۰ تومان'), true);
    assert.equal(text.includes(TEXT_ATTACK), true, 'hostile unit is shown as literal text');
  });
});

test('order cards label tracking and show only reported payment method and status', async () => {
  await withPage(async (page) => {
    await page.evaluate(rows => renderOrders(rows), [
      order({id:'ORDER-CASH',paymentMethod:'CASH',paymentStatus:'PENDING',pricing:{currencyUnit:'toman'}}),
      order({id:'ORDER-ONLINE',paymentMethod:'ONLINE',paymentStatus:'PAID'}),
      order({id:'ORDER-UNKNOWN',paymentMethod:TEXT_ATTACK,paymentStatus:TEXT_ATTACK}),
      order({id:'ORDER-FAILED',paymentMethod:'ONLINE',paymentStatus:'FAILED'})
    ]);
    const cards = page.locator('#ordersList > div');
    assert.match(await cards.nth(0).textContent(), /کد پیگیری:ORDER-CASH/);
    assert.match(await cards.nth(0).textContent(), /روش پرداخت: نقدی \| وضعیت پرداخت: در انتظار پرداخت/);
    assert.match(await cards.nth(0).textContent(), /۸۰۰٬۰۰۰ تومان/);
    assert.match(await cards.nth(1).textContent(), /روش پرداخت: اینترنتی \| وضعیت پرداخت: موفق و تایید شده/);
    assert.match(await cards.nth(2).textContent(), /روش پرداخت: نامشخص \| وضعیت پرداخت: نامشخص/);
    assert.match(await cards.nth(3).textContent(), /وضعیت پرداخت: ناموفق/);
    await assertSafeMarkup(page, 'ordersList');
  });
});

test('order cards have readable 16px text for details, status, code, amount and actions', async () => {
  await withPage(async page => {
    await page.evaluate(rows => renderOrders(rows), [
      order({id:'ORDER-FONT-A',paymentMethod:'CASH',paymentStatus:'PENDING'}),
      order({id:'ORDER-FONT-B',status:'COMPLETED',completion:{status:'completed',actualHours:4,finalAmount:600000}})
    ]);
    const selector = '#ordersList .admin-order-details p, #ordersList .admin-order-heading > span, #ordersList .admin-order-actions button, #ordersList .admin-order-amount';
    const sizes = await page.locator(selector).evaluateAll(nodes => nodes.map(n => getComputedStyle(n).fontSize));
    assert.ok(sizes.length >= 15);
    assert.ok(sizes.every(size => size === '16px'), JSON.stringify(sizes));
  });
});

test('completed orders show the final amount and actual hours instead of the booking estimate', async () => {
  await withPage(async (page) => {
    await page.evaluate(row => renderOrders([row]), order({status:'COMPLETED',price:880000,
      completion:{status:'completed',actualHours:5,finalAmount:1130000}}));
    const text = await page.locator('#ordersList').textContent();
    assert.ok(text.includes('مبلغ نهایی: ۱٬۱۳۰٬۰۰۰ تومان'));
    assert.ok(text.includes('ساعات واقعی کار: ۵ ساعت'));
    assert.ok(!text.includes('۸۸۰٬۰۰۰'));
  });
});

test('worker text fields are literal text, not executable HTML', async (t) => {
  for (const field of ['name', 'phone', 'nationalId', 'bankSheba', 'address']) {
    await t.test(field, () => withPage(async (page) => {
      await page.evaluate((row) => renderWorkers([row]), worker({ [field]: TEXT_ATTACK }));
      await assertSafeMarkup(page, 'workersList');
      assert.ok((await page.locator('#workersList').textContent()).includes(TEXT_ATTACK));
      assert.equal(await page.locator('#workersList img').count(), 1, 'only the intended avatar remains');
    }));
  }
});

test('order text and nonnumeric amount cannot inject HTML', async (t) => {
  for (const field of ['id', 'serviceTitle', 'customerName', 'customerPhone', 'address', 'dateLabel', 'time', 'cleanerName', 'price']) {
    await t.test(field, () => withPage(async (page) => {
      await page.evaluate((row) => renderOrders([row]), order({ [field]: TEXT_ATTACK }));
      await assertSafeMarkup(page, 'ordersList');
      assert.equal(await page.locator('#ordersList img').count(), 0);
      assert.ok((await page.locator('#ordersList').textContent()).includes(TEXT_ATTACK));
    }));
  }
});

test('avatar attributes and unsafe image URL schemes are rejected', async (t) => {
  const attacks = {
    'double-quote attribute breakout': 'x" onerror="window.__xssHits.push(\'avatar\')',
    'single-quote and markup breakout': "x'><svg onload=window.__xssHits.push('avatar')></svg>",
    'javascript scheme': "javascript:window.__xssHits.push('avatar')",
    'case-insensitive javascript scheme': "JaVaScRiPt:window.__xssHits.push('avatar')",
    'vbscript scheme': 'vbscript:msgbox(1)',
    'HTML data URI': 'data:text/html,<script>window.__xssHits.push("avatar")</script>',
    'SVG data URI': 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="window.__xssHits.push(\'avatar\')"/>',
    'base64 SVG data URI': 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="window.__xssHits.push(\'avatar\')"/>').toString('base64'),
    'URL control character': "java\nscript:window.__xssHits.push('avatar')",
  };
  for (const [name, avatar] of Object.entries(attacks)) {
    await t.test(name, () => withPage(async (page) => {
      await page.evaluate((row) => renderWorkers([row]), worker({ avatar }));
      await assertSafeMarkup(page, 'workersList');
      assert.equal(await page.locator('#workersList img').count(), 1);
      const src = await page.locator('#workersList img').getAttribute('src');
      assert.notEqual(src, avatar, 'unsafe input must not become the image URL');
      assert.equal(src.startsWith('data:image/svg+xml;utf8,'), true, 'rejected avatars use the local inert placeholder');
      assert.equal(src.includes('__xssHits') || src.includes('script'), false);
    }));
  }
});

test('supported HTTP, relative and raster data avatars stay usable', async (t) => {
  for (const avatar of [
    'https://example.invalid/avatar.png', 'http://example.invalid/avatar.png', '/test-avatar.png',
    'data:image/png;base64,' + PNG, 'data:image/jpeg;base64,/9j/2Q==',
    'data:image/jpg;base64,/9j/2Q==', 'data:image/webp;base64,UklGRgAAAABXRUJQ',
  ]) {
    await t.test(avatar.split(',')[0], () => withPage(async (page) => {
      await page.evaluate((row) => renderWorkers([row]), worker({ avatar }));
      const src = await page.locator('#workersList img').getAttribute('src');
      assert.equal(new URL(src, origin).href, new URL(avatar, origin).href);
      await assertSafeMarkup(page, 'workersList');
    }));
  }
});

test('unknown status values cannot create classes, attributes or executable content', async () => {
  await withPage(async (page) => {
    await page.evaluate(({ w, o }) => { renderWorkers([w]); renderOrders([o]); }, {
      w: worker({ status: TEXT_ATTACK }), o: order({ status: TEXT_ATTACK }),
    });
    await assertSafeMarkup(page, 'workersList');
    await assertSafeMarkup(page, 'ordersList');
    assert.match(await page.locator('#workersList').textContent(), /وضعیت نامشخص/);
    assert.match(await page.locator('#ordersList').textContent(), /وضعیت نامشخص/);
    assert.equal(await page.locator('#ordersList button').count(), 0);
  });
});

test('untrusted worker and order IDs are inert and use encoded API paths when clicked', async (t) => {
  for (const kind of ['worker', 'order']) {
    await t.test(kind, () => withPage(async (page) => {
      const id = "id');window.__xssHits.push('" + kind + "-id');//?/#";
      const listId = kind === 'worker' ? 'workersList' : 'ordersList';
      const pathname = kind === 'worker'
        ? '/api/admin/users/' + encodeURIComponent(id) + '/status'
        : '/api/admin/orders/' + encodeURIComponent(id);
      const calls = [];
      await page.route(origin + pathname, async (route) => {
        calls.push({ method: route.request().method(), body: route.request().postDataJSON() });
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false}' });
      });
      await page.evaluate(({ kind, w, o }) => kind === 'worker' ? renderWorkers([w]) : renderOrders([o]), {
        kind, w: worker({ id }), o: order({ id, status: 'CANCEL_REQUESTED' }),
      });
      const button = page.locator('#' + listId + (kind === 'worker' ? ' button[data-action="worker-status"]' : ' button'));
      assert.equal(await button.getAttribute('onclick'), null, 'untrusted IDs must not enter inline JavaScript attributes');
      if (kind === 'order') await page.locator('#tabOrdersBtn').click();
      await button.click();
      await page.waitForFunction(() => window.__xssHits.length === 0);
      await assertSafeMarkup(page, listId);
      assert.deepEqual(calls, [{ method: 'PUT', body: { status: kind === 'worker' ? 'APPROVED' : 'CANCELLED' } }]);
    }));
  }
});

test('real API data with injected worker and order text renders inertly', async () => {
  const w = worker({ id: 'WORKER-STORED-XSS', phone: '09120000103', name: TEXT_ATTACK, address: TEXT_ATTACK });
  store.createUser(w);
  store.createOrder(order({ id: 'ORDER-STORED-XSS', serviceTitle: TEXT_ATTACK, customerName: TEXT_ATTACK, address: TEXT_ATTACK }));
  await withPage(async (page) => {
    await assertSafeMarkup(page, 'workersList');
    await assertSafeMarkup(page, 'ordersList');
    assert.ok((await page.locator('#workersList').textContent()).includes(TEXT_ATTACK));
    assert.ok((await page.locator('#ordersList').textContent()).includes(TEXT_ATTACK));
  });
});

test('admin resets a worker bank PIN through the real panel only after identity confirmation and a reason', async () => {
  const w = worker({ id: 'WORKER-BANK-RESET', phone: '09120000105', status: 'APPROVED', idDoc: 'existing-identity-document', bankSheba: 'IR820540102680020817909002' });
  store.createUser(w);
  assert.equal(store.workerBank.savePin(w.id, { newPin: '123456', expectedVersion: 0 }).code, 'ok');
  await withPage(async page => {
    await page.evaluate(row => renderWorkers([row]), w);
    await page.getByRole('button', { name: 'بازنشانی رمز شبا', exact: true }).click();
    const panel = page.locator('[data-bank-reset="WORKER-BANK-RESET"]');
    await page.waitForFunction(() => document.querySelector('[data-bank-reset] [role="status"]').textContent.includes('رمز دارد'));
    assert.ok((await panel.textContent()).includes('IR82****9002'));
    assert.equal((await panel.textContent()).includes(w.bankSheba), false);
    await panel.getByRole('button', { name: 'بازنشانی رمز و ارسال اعلان' }).click();
    assert.equal(store.workerBank.read(w.id).bankDetails.hasPin, true);
    await panel.getByRole('checkbox').check();
    await panel.getByLabel('دلیل بازنشانی (الزامی)').fill('هویت با مدرک ثبت‌شده تطبیق داده شد');
    const saved = page.waitForResponse(response => response.url() === origin + '/api/admin/workers/' + w.id + '/bank-pin/reset' && response.request().method() === 'POST');
    await panel.getByRole('button', { name: 'بازنشانی رمز و ارسال اعلان' }).click();
    assert.equal((await saved).status(), 200);
    await page.waitForFunction(() => document.querySelector('[data-bank-reset] [role="status"]').textContent.includes('رمز بازنشانی و اعلان ثبت شد'));
    assert.equal(store.workerBank.read(w.id).bankDetails.hasPin, true);
    assert.equal(store.workerBank.read(w.id).bankDetails.pinTemporary, true);
    await panel.getByRole('button', { name: 'نمایش رمز موقت', exact: true }).click();
    assert.match(await panel.getByLabel('رمز موقت؛ فقط این بار نمایش داده می‌شود').inputValue(), /^\d{6}$/);
    assert.equal(store.getUser(w.id).bankSheba, w.bankSheba);
    assert.equal(store.getUser(w.id).status, 'APPROVED');
  });
});

test('ordinary content, dashboard classes, empty states and existing button operations are preserved', async () => {
  const w = worker({ id: 'WORKER-NORMAL', phone: '09120000104', name: 'متخصص & «آزمایشی»', ...identityFixture('APPROVED') });
  store.createUser(w);
  const o = order({ id: 'ORDER-NORMAL', status: 'CANCEL_REQUESTED', cancelRequestedAt: new Date().toISOString() });
  store.createOrder(o);
  await withPage(async (page) => {
    await page.evaluate(() => {
      const originalLoad = loadAllData;
      window.__operationLoads = [];
      loadAllData = () => {
        const pending = originalLoad();
        window.__operationLoads.push(pending);
        return pending;
      };
    });
    await page.evaluate(({ w, o }) => { renderWorkers([w]); renderOrders([o]); }, { w, o });
    assert.match(await page.locator('#workersList > div').getAttribute('class'), /\bflex-col md:flex-row\b.*\bitems-stretch md:items-center\b/);
    assert.equal(await page.locator('#workersList img').getAttribute('class'), 'w-12 h-12 rounded-full border-2 border-emerald-500 object-cover');
    const orderCard = page.locator('#ordersList > div');
    assert.match(await orderCard.getAttribute('class'), /\bflex-col\b/);
    assert.equal(await orderCard.locator('.admin-order-details').count(), 1);
    assert.equal(await orderCard.locator('.admin-order-actions .admin-order-amount').count(), 1);
    assert.match(await orderCard.textContent(), /دوشنبه ۲۰ مهر ۱۴۰۵/);
    assert.match(await page.locator('#workersList').textContent(), /متخصص & «آزمایشی»/);
    assert.match(await page.locator('#ordersList').textContent(), /۸۰۰٬۰۰۰ تومان/);
    const approved = page.waitForResponse((response) => response.url() === origin + '/api/admin/users/WORKER-NORMAL/status' && response.request().method() === 'PUT');
    await page.locator('#workersList button[data-action="worker-status"]').click();
    assert.equal((await approved).status(), 200);
    assert.equal(store.getUser(w.id).status, 'APPROVED');
    await page.waitForFunction(() => document.getElementById('workersList').textContent.includes('غیرفعال‌سازی'));
    await page.evaluate((row) => renderWorkers([row]), worker({ ...w, status: 'APPROVED' }));
    const blocked = page.waitForResponse((response) => response.url() === origin + '/api/admin/users/WORKER-NORMAL/status' && response.request().method() === 'PUT');
    await page.locator('#workersList button[data-action="worker-status"]').click();
    assert.equal((await blocked).status(), 200);
    assert.equal(store.getUser(w.id).status, 'BLOCKED');
    await page.evaluate((row) => renderOrders([row]), o);
    await page.locator('#tabOrdersBtn').click();
    const cancelled = page.waitForResponse((response) => response.url() === origin + '/api/admin/orders/ORDER-NORMAL' && response.request().method() === 'PUT');
    await page.locator('#ordersList > div', { hasText: 'ORDER-NORMAL' }).getByRole('button', { name: 'تأیید لغو', exact: true }).click();
    assert.equal((await cancelled).status(), 200);
    assert.equal(store.getOrder(o.id).status, 'CANCELLED');
    // Each mutation starts an asynchronous refresh. Finish those refreshes
    // before checking an explicitly rendered empty-state fixture.
    await page.waitForFunction(() => window.__operationLoads.length === 3);
    await page.evaluate(() => Promise.all(window.__operationLoads));
    await page.evaluate(() => { renderWorkers([]); renderOrders([]); });
    assert.equal(await page.locator('#workersList').textContent(), 'هیچ متخصصی ثبت‌نام نکرده است.');
    assert.equal(await page.locator('#ordersList').textContent(), 'هیچ سفارشی وجود ندارد.');
  });
});

test('administrator can open and close a stored worker document without exposing it in the list', async () => {
  const { createWorkerDocumentStorage } = require('./workerDocumentStorage');
  const storage = createWorkerDocumentStorage(process.env.PAKSHO_WORKER_DOC_DIR);
  const stored = storage.uploadWorkerDocument({ buffer: Buffer.from(PNG, 'base64'), ext: 'png' });
  const w = worker({ id: 'WORKER-DOC-PREVIEW', phone: '09120000987', idDoc: stored.documentId });
  store.createUser(w);
  await withPage(async page => {
    await page.evaluate(row => renderWorkers([row]), { ...w, hasIdDoc: true, idDoc: undefined });
    await page.locator('#tabWorkersBtn').click();
    const panel = page.locator('[data-worker-document]');
    assert.equal(await panel.locator('img').count(), 0);
    await panel.getByRole('button', { name: 'مشاهده مدرک هویتی' }).click();
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-worker-document] img');
      return img && img.complete && img.naturalWidth > 0;
    });
    assert.equal(await panel.locator('img').getAttribute('alt'), 'تصویر مدرک هویتی متخصص');
    await panel.getByRole('button', { name: 'بستن تصویر مدرک' }).click();
    assert.equal(await panel.locator('img').count(), 0);
    await page.route('**/api/admin/workers/WORKER-DOC-PREVIEW/document', route => route.fulfill({ status: 404 }));
    await panel.getByRole('button', { name: 'مشاهده مدرک هویتی' }).click();
    await page.waitForFunction(() => document.querySelector('[data-worker-document] [role=status]').textContent.includes('یافت نشد'));
    assert.equal(await panel.locator('img').count(), 0);
    await page.evaluate(row => renderWorkers([row]), { ...w, hasIdDoc: false, idDoc: undefined });
    assert.equal(await page.locator('[data-worker-document] button').count(), 0);
    assert.match(await page.locator('[data-worker-document]').textContent(), /ثبت نشده/);
  });
});

function identityFixture(review = 'PENDING') {
  const { createWorkerDocumentStorage } = require('./workerDocumentStorage');
  const storage = createWorkerDocumentStorage(process.env.PAKSHO_WORKER_DOC_DIR);
  const documents = Object.fromEntries(['nationalId', 'birthCertificate', 'criminalRecord'].map(kind => [
    kind, { ...storage.uploadWorkerDocument({ buffer: Buffer.from(PNG, 'base64'), ext: 'png' }), review },
  ]));
  return { idDoc: documents.nationalId.documentId, workerIdentityDocuments: documents };
}

test('administrator views and reviews each of the three identity documents separately', async () => {
  const w = worker({ id: 'WORKER-THREE-DOCS', phone: '09120000988', ...identityFixture() });
  store.createUser(w);
  await withPage(async page => {
    await page.locator('#tabWorkersBtn').click();
    const card = page.locator('#workersList > div', { hasText: w.phone });
    await card.waitFor();
    assert.equal(await card.locator('[data-worker-document]').count(), 3);
    const labels = { nationalId: 'تصویر کارت ملی', birthCertificate: 'کپی شناسنامه', criminalRecord: 'گواهی عدم سوءپیشینه' };
    for (const [kind, label] of Object.entries(labels)) {
      const panel = card.locator('[data-worker-document="' + kind + '"]');
      assert.equal(await panel.locator('img').count(), 0);
      await panel.getByRole('button', { name: 'مشاهده ' + label, exact: true }).click();
      await panel.getByRole('button', { name: 'تأیید این مدرک', exact: true }).waitFor();
      assert.equal(await panel.locator('img').getAttribute('alt'), label);
      const reviewed = page.waitForResponse(response => response.url().endsWith('/documents/' + kind + '/review') && response.request().method() === 'PUT');
      await panel.getByRole('button', { name: 'تأیید این مدرک', exact: true }).click();
      assert.equal((await reviewed).status(), 200);
      await panel.getByRole('status').filter({ hasText: 'تأیید شده' }).waitFor();
      assert.equal(store.getUser(w.id).workerIdentityDocuments[kind].review, 'APPROVED');
    }
    const approved = page.waitForResponse(response => response.url().endsWith('/api/admin/users/' + w.id + '/status') && response.request().method() === 'PUT');
    await card.locator('button[data-action="worker-status"]').click();
    assert.equal((await approved).status(), 200);
    assert.equal(store.getUser(w.id).status, 'APPROVED');
  });
});
