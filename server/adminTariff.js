'use strict';

// This script uses the dashboard's existing admin session and DOM helpers.
let tariffState = null;
let tariffAttempt = null;
let tariffBusy = false;
let tariffBlocked = false;
const tariffModelLabels = { fixed: 'برای هر خدمت', hourly: 'برای هر ساعت', count: 'برای هر عدد', area: 'برای هر متر مربع' };
// Display names mirror the existing app catalog; prices always come from the tariff.
const tariffServiceLabels = {
  home_unit_cleaning: 'نظافت داخل منزل / واحد', staircase_common_areas: 'نظافت راه‌پله و مشاعات',
  office_company_cleaning: 'نظافت دفاتر اداری و شرکت‌ها', sofa_carpet_washing: 'مبل‌شویی و فرش‌شویی در محل',
  hourly_labor: 'درخواست کارگر ساعتی', patient_companion: 'همراه مریض', building_painting: 'نقاشی ساختمان',
};
const tariffInputClass = 'block w-full bg-slate-900 border border-slate-600 rounded-lg p-2 mt-1';
// خدماتی که پکیج مواد شوینده برایشان قابل قیمت‌گذاری است (تصمیم مالک، ۱۹ نوامبر ۲۰۲۶). مبل‌شویی جزو اینها نیست.
const tariffDetergentServiceIds = new Set(['home_unit_cleaning', 'office_company_cleaning', 'staircase_common_areas']);

function tariffMessage(text, buttonId) {
  const message = document.getElementById('tariffMessage');
  const button = buttonId && document.getElementById(buttonId);
  if (button && button.nextElementSibling !== message) button.after(message);
  message.textContent = text;
}

function tariffError(code) {
  const messages = {
    TARIFF_NOT_CONFIGURED: 'تعرفه این استقرار هنوز راه‌اندازی نشده است. راه‌اندازی اولیه باید توسط پشتیبان انجام شود.',
    TARIFF_DAMAGED: 'تعرفه معتبر قابل خواندن نیست. با پشتیبان تماس بگیرید.',
    TARIFF_INVALID: 'نسخه یا بازه اعتبار معتبر نیست؛ هم‌پوشانی با تعرفه منتشرشده را بررسی کنید.',
    REVISION_CONFLICT: 'تعرفه در جای دیگری تغییر کرده است. بازخوانی کنید و تغییر را دوباره بررسی کنید.',
    REQUEST_CONFLICT: 'این تلاش با اطلاعات قبلی سازگار نیست. تعرفه را بازخوانی کنید.',
    INPUT_INVALID: 'نرخ‌ها و زمان‌های واردشده را بررسی کنید.',
    IO_FAILED: 'ذخیره تعرفه تأیید نشد. نتیجه تلاش قبلی را دوباره بررسی کنید.',
  };
  return messages[code] || 'عملیات انجام نشد. اطلاعات را بازخوانی و دوباره بررسی کنید.';
}

function tariffControls() {
  document.querySelectorAll('#tariffContent fieldset').forEach((node) => {
    node.disabled = tariffBusy || tariffBlocked || !!tariffAttempt;
  });
  document.getElementById('tariffRefresh').disabled = tariffBusy || !!tariffAttempt;
  const retry = document.getElementById('tariffRetry');
  retry.hidden = !tariffAttempt;
  retry.disabled = tariffBusy;
}

function tariffUniqueId(prefix) {
  const bytes = new Uint32Array(4);
  crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, (value) => value.toString(16).padStart(8, '0')).join('');
}

function tariffDate(value) {
  return value == null ? 'بدون پایان' : new Date(value).toLocaleString('fa-IR');
}

function tariffLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function tariffInstant(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) throw new Error('تاریخ و ساعت را انتخاب کنید.');
  return date.toISOString();
}

function tariffRate(value) {
  const digits = value.trim().replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  const normalized = /^\d{1,3}(?:[٬,]\d{3})+$/.test(digits) ? digits.replace(/[٬,]/g, '') : digits;
  const amount = Number(normalized);
  if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(amount)) throw new Error('نرخ باید عدد صحیح و نامنفی باشد.');
  return amount;
}

function tariffFactor(value, label = 'ضریب') {
  const number = Number(String(value).replace('٫', '.').trim());
  if (!Number.isFinite(number) || number <= 0 || number > 10) {
    throw new Error(label + ' باید عددی مثبت و کمتر از ۱۰ باشد.');
  }
  return Math.round(number * 10000);
}

function tariffField(parent, label, id, type, value) {
  const wrapper = adminElement('label', 'block text-sm', label);
  const input = adminElement('input', type === 'checkbox' ? '' : tariffInputClass);
  input.id = id;
  input.type = type;
  input.value = value;
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}

function tariffVersionSelect(parent, label, id, versions) {
  const wrapper = adminElement('label', 'block text-sm', label);
  const select = adminElement('select', tariffInputClass);
  select.id = id;
  for (const version of versions) {
    const option = adminElement('option', '', (version.status === 'draft' ? 'پیش‌نویس' : 'منتشرشده') +
      ' از ' + tariffDate(version.validFrom) + ' تا ' + tariffDate(version.validTo) + ' — ' + version.id);
    option.value = version.id;
    select.append(option);
  }
  wrapper.append(select);
  parent.append(wrapper);
  return select;
}

function tariffAdjustments(parent, service) {
  const details = [];
  for (const item of service.surcharges) details.push('هزینه جانبی ' + item.id + ': ' + item.amount + ' ' + tariffState.currencyUnit);
  for (const item of service.factors) details.push('ضریب ' + item.id + ': ' + (item.basisPoints / 10000));
  for (const item of service.discounts) details.push('تخفیف ' + item.id + ': ' + (item.basisPoints / 100) + '٪');
  if (service.minQuantity != null) details.push('حداقل مقدار: ' + service.minQuantity);
  if (service.model === 'hourly') {
    const baseHourlyRate = Math.max(service.rate, Math.ceil((service.minCharge ?? 0) / (service.minQuantity ?? 1)));
    details.push('دستمزد ساعت اضافه: ' + (service.extraHourlyRate ?? (baseHourlyRate + Math.ceil(baseHourlyRate / 4))).toLocaleString('fa-IR'));
  }
  if (service.minCharge != null) details.push('حداقل مبلغ خدمت: ' + service.minCharge.toLocaleString('fa-IR'));
  if (service.maxQuantity != null) details.push('حداکثر مقدار: ' + service.maxQuantity);
  if (service.staircaseKey && service.stairLabels) {
    for (const [key, label] of Object.entries(service.stairLabels)) details.push(label + ' ' + service.staircaseRates[key].toLocaleString('fa-IR'));
  }
  if (details.length) parent.append(adminElement('p', 'text-xs text-slate-300', details.join(' | ')));
}

function tariffOptionValue(value, label) {
  const text = value.trim();
  if (!text) throw new Error(label + ' را وارد کنید.');
  if (text === 'true') return true;
  if (text === 'false') return false;
  return text;
}

function tariffAdjustmentFields(parent, service, index, omitSurchargeOptionId = null) {
  const panel = adminElement('div', 'border border-slate-600 rounded-lg p-3 space-y-3');
  panel.append(adminElement('p', 'font-semibold text-sm', 'هزینه‌های جانبی، ضرایب و تخفیف‌های این خدمت'));
  panel.append(adminElement('p', 'text-xs text-slate-300',
    'برای هر ردیف، شناسه را لاتین و یکتا وارد کنید. مقدار شرط می‌تواند true، false یا متن باشد. ردیف خالی ذخیره نمی‌شود.'));
  const surchargeRows = adminElement('div', 'space-y-2');
  const factorRows = adminElement('div', 'space-y-2');
  const discountRows = adminElement('div', 'space-y-2');
  const makeRow = (kind, value = {}) => {
    const row = adminElement('div', 'admin-field-grid border-t border-slate-700 pt-2');
    const id = tariffField(row, 'شناسه', 'tariff' + kind + 'Id-' + index + '-' + tariffUniqueId(''), 'text', value.id || '');
    const optionId = kind === 'Discount' ? null : tariffField(row, 'نام گزینه', 'tariff' + kind + 'Option-' + index + '-' + tariffUniqueId(''), 'text', value.optionId || '');
    const equals = kind === 'Factor' ? tariffField(row, 'مقدار شرط', 'tariffFactorEquals-' + index + '-' + tariffUniqueId(''), 'text', value.equals === true ? 'true' : value.equals === false ? 'false' : String(value.equals ?? '')) : null;
    const amount = tariffField(row, kind === 'Surcharge' ? 'مبلغ (تومان)' : kind === 'Factor' ? 'ضریب (مثلاً ۲ برای دوبرابر)' : 'درصد تخفیف',
      'tariff' + kind + 'Value-' + index + '-' + tariffUniqueId(''), 'text', kind === 'Surcharge' ? String(value.amount ?? '') : kind === 'Factor' ? String((value.basisPoints ?? 10000) / 10000) : String((value.basisPoints ?? 0) / 100));
    amount.inputMode = 'decimal';
    const remove = adminElement('button', 'bg-slate-700 px-3 py-2 rounded-lg self-end', 'حذف ردیف');
    remove.type = 'button';
    remove.onclick = () => row.remove();
    row.append(remove);
    return row;
  };
  const section = (title, rows, kind, values) => {
    const block = adminElement('div', 'space-y-2');
    block.append(adminElement('p', 'text-sm', title));
    for (const value of values) rows.append(makeRow(kind, value));
    const add = adminElement('button', 'bg-slate-700 px-3 py-2 rounded-lg text-sm', 'افزودن ردیف');
    add.type = 'button';
    add.onclick = () => rows.append(makeRow(kind));
    block.append(rows, add);
    panel.append(block);
  };
  section('هزینهٔ جانبی: یک‌بار برای کل سفارش', surchargeRows, 'Surcharge',
    (service.surcharges || []).filter((item) => item.optionId !== omitSurchargeOptionId));
  section('ضریب: روی مبلغ خدمت اعمال می‌شود', factorRows, 'Factor', service.factors || []);
  section('تخفیف: درصد از مبلغ خدمت', discountRows, 'Discount', service.discounts || []);
  parent.append(panel);
  const rows = (container) => Array.from(container.children);
  return () => {
    const surcharges = rows(surchargeRows).map((row) => {
      const fields = row.querySelectorAll('input');
      const [id, optionId, amount] = fields;
      if (![id.value, optionId.value, amount.value].some((value) => value.trim())) return null;
      return { id: tariffOptionValue(id.value, 'شناسه هزینه جانبی'), optionId: tariffOptionValue(optionId.value, 'نام گزینه هزینه جانبی'), amount: tariffRate(amount.value) };
    }).filter(Boolean);
    const factors = rows(factorRows).map((row) => {
      const fields = row.querySelectorAll('input');
      const [id, optionId, equals, basisPoints] = fields;
      if (![id.value, optionId.value, equals.value, basisPoints.value].some((value) => value.trim())) return null;
      return { id: tariffOptionValue(id.value, 'شناسه ضریب'), optionId: tariffOptionValue(optionId.value, 'نام گزینه ضریب'),
        equals: tariffOptionValue(equals.value, 'مقدار شرط ضریب'), basisPoints: tariffFactor(basisPoints.value) };
    }).filter(Boolean);
    const discounts = rows(discountRows).map((row) => {
      const fields = row.querySelectorAll('input');
      const [id, basisPoints] = fields;
      if (![id.value, basisPoints.value].some((value) => value.trim())) return null;
      const percent = Number(String(basisPoints.value).replace('٫', '.').trim());
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new Error('درصد تخفیف باید بین صفر تا صد باشد.');
      return { id: tariffOptionValue(id.value, 'شناسه تخفیف'), basisPoints: Math.round(percent * 100) };
    }).filter(Boolean);
    return { surcharges, factors, discounts };
  };
}

async function loadAdminTariff() {
  if (tariffBusy || tariffAttempt) return;
  // Keep the live status when the editor is replaced during a reload.
  document.getElementById('tariffRefresh').before(document.getElementById('tariffMessage'));
  tariffBusy = true;
  tariffControls();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let feedback = 'ارتباط با سرور برقرار نشد. دوباره بازخوانی کنید.';
  try {
    if (!(await ensureAdmin())) return;
    const response = await fetch('/api/admin/tariff-versions', { headers: adminHeaders(), cache: 'no-store', signal: controller.signal });
    if (response.status === 401) {
      adminToken = '';
      sessionStorage.removeItem('paksho_admin_token');
      feedback = 'نشست مدیر پایان یافته است. برای ورود مجدد، بازخوانی کنید.';
      throw new Error(feedback);
    }
    const data = await response.json();
    if (response.status === 409 && data.code === 'TARIFF_NOT_CONFIGURED' && data.canCreate && Array.isArray(data.setup && data.setup.services)) {
      tariffState = null;
      tariffBlocked = false;
      renderTariffSetup(data.setup.services);
      tariffMessage('هنوز تعرفه‌ای ثبت نشده است. قیمت هر خدمت را بنویسید. تا ثبت نکنید، مشتری قیمتی نمی‌بیند.');
      return;
    }
    if (!response.ok || !data.success) {
      feedback = tariffError(data.code);
      throw new Error(feedback);
    }
    tariffState = data;
    tariffBlocked = false;
    renderAdminTariff();
    tariffMessage('تعرفه خوانده شد. تغییر نرخ فقط پس از انتشار نسخه تازه مؤثر می‌شود.');
  } catch (error) {
    tariffState = null;
    tariffBlocked = true;
    document.getElementById('tariffContent').replaceChildren();
    tariffMessage(feedback);
  } finally {
    clearTimeout(timeout);
    tariffBusy = false;
    tariffControls();
  }
}

function renderTariffSetup(services) {
  const container = document.getElementById('tariffContent');
  container.replaceChildren(adminElement('p', 'text-sm', 'مبلغی از قبل نوشته نشده است. قیمت هر خدمت را به تومان وارد کنید.'));
  const editor = adminElement('fieldset', 'bg-slate-800 rounded-xl p-4 space-y-3');
  editor.append(adminElement('legend', 'font-bold', 'ثبت اولین تعرفه'));
  const inputs = services.map((service) => {
    const input = tariffField(editor, (tariffServiceLabels[service.id] || service.id) + ' — ' + (tariffModelLabels[service.model] || service.model) + ' (تومان)',
      'tariffSetup-' + service.id, 'text', '');
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    return { id: service.id, input };
  });
  const save = adminElement('button', 'bg-sky-700 px-4 py-2 rounded-xl', 'ثبت تعرفه');
  save.id = 'tariffSetupSave';
  save.type = 'button';
  save.onclick = () => saveInitialTariff(inputs);
  editor.append(save);
  container.append(editor);
}

async function saveInitialTariff(inputs) {
  if (tariffBusy || tariffAttempt) return;
  const rates = {};
  try {
    for (const item of inputs) {
      const amount = tariffRate(item.input.value);
      if (amount < 1) throw new Error('قیمت هر خدمت را با عدد بزرگ‌تر از صفر بنویسید.');
      rates[item.id] = amount;
    }
  } catch (error) {
    tariffMessage(error.message);
    return;
  }
  tariffBusy = true;
  tariffControls();
  let saved = false;
  try {
    const response = await fetch('/api/admin/tariff-setup', {
      method: 'POST', headers: adminHeaders(), body: JSON.stringify({ requestId: tariffUniqueId('setup-'), rates }),
    });
    if (response.status === 401) {
      adminToken = '';
      sessionStorage.removeItem('paksho_admin_token');
      tariffMessage('نشست مدیر پایان یافته است. برای ورود مجدد، بازخوانی کنید.');
      return;
    }
    const data = await response.json();
    if (!response.ok || !data.success) {
      tariffMessage(data.code === 'INPUT_INVALID'
        ? 'قیمت هر خدمت را با عدد بزرگ‌تر از صفر بنویسید.'
        : tariffError(data.code));
      return;
    }
    saved = true;
    tariffMessage('تعرفه ثبت شد. از این پس مشتری همین قیمت‌ها را می‌بیند.');
  } catch {
    tariffMessage('ارتباط با سرور برقرار نشد. دوباره تلاش کنید.');
  } finally {
    tariffBusy = false;
    tariffControls();
  }
  if (saved) await loadAdminTariff();
}

function staircaseFields(row, service, flatInput, detergent) {
  if (!service.staircaseRates || !service.stairLabels) return null;
  const toggle = tariffField(row, 'استفاده از تعرفهٔ محاسباتی راه‌پله در این پیش‌نویس', 'staircaseEnabled', 'checkbox', 'on');
  toggle.checked = Boolean(service.staircaseKey);
  const panel = adminElement('div', 'admin-field-grid admin-field-wide rounded-xl p-3');
  const inputs = Object.entries(service.stairLabels).map(([key, label]) => {
    const unit = key === 'noLiftPercent' ? ' (درصد)' :
      ['includedFloors', 'liftFromFloor'].includes(key) ? '' : ' (تومان)';
    const input = tariffField(panel, label + unit, 'stairRate-' + key, 'text', String(service.staircaseRates[key]));
    input.inputMode = 'numeric';
    return [key, input];
  });
  function update() {
    panel.hidden = !toggle.checked;
    flatInput.parentElement.hidden = toggle.checked;
    if (detergent) detergent.parentElement.hidden = toggle.checked;
  }
  toggle.onchange = update;
  row.append(panel);
  update();
  return () => toggle.checked ? Object.fromEntries(inputs.map(([key, input]) => [key, tariffRate(input.value)])) : null;
}

function renderAdminTariff() {
  const container = document.getElementById('tariffContent');
  container.replaceChildren(adminElement('p', 'text-center text-sm', 'شرکت: ' + tariffState.companyId + ' | واحد پول: ' + tariffState.currencyUnit));
  if (!tariffState.versions.length) {
    container.append(adminElement('p', 'text-sm', 'هنوز نسخه‌ای برای کپی‌کردن وجود ندارد. ثبت خدمات اولیه باید توسط پشتیبان انجام شود.'));
    return;
  }
  const editor = adminElement('fieldset', 'bg-slate-800 rounded-xl p-4 space-y-3');
  const heading = adminElement('h4', 'font-bold', 'ساخت پیش‌نویس با نرخ‌های تازه');
  heading.id = 'tariffDraftHeading';
  editor.setAttribute('aria-labelledby', heading.id);
  editor.append(heading);
  const source = tariffVersionSelect(editor, 'نسخه مبنا', 'tariffSource', tariffState.versions);
  const rates = adminElement('div', 'space-y-3');
  editor.append(rates);
  const start = tariffField(editor, 'شروع اعتبار، الزامی (به وقت دستگاه شما)', 'tariffDraftFrom', 'datetime-local', '');
  start.required = true;
  const end = tariffField(editor, 'پایان اعتبار، اختیاری (به وقت دستگاه شما)', 'tariffDraftTo', 'datetime-local', '');
  let serviceInputs = [];
  function selectSource() {
    const version = tariffState.versions.find((item) => item.id === source.value);
    rates.replaceChildren();
    serviceInputs = Object.entries(version.services).map(([id, service], index) => {
      const row = adminElement('div', 'admin-field-grid admin-settings-group');
      const input = tariffField(row, (tariffServiceLabels[id] || id) + ' — ' + tariffModelLabels[service.model] + ' (' + tariffState.currencyUnit + ')',
        'tariffRate' + index, 'text', String(service.rate));
      input.inputMode = 'numeric';
      let minHours = null;
      let minCharge = null;
      let extraHourlyRate = null;
      if (service.model === 'hourly') {
        minHours = tariffField(row, 'حداقل مدت سفارش (ساعت)', 'tariffMinHours' + index, 'text', String(service.minQuantity ?? ''));
        minCharge = tariffField(row, 'حداقل مبلغ خدمت (' + tariffState.currencyUnit + ')', 'tariffMinCharge' + index, 'text', String(service.minCharge ?? ''));
        minHours.inputMode = 'numeric';
        minCharge.inputMode = 'numeric';
        extraHourlyRate = tariffField(row, 'دستمزد هر ساعت اضافه (' + tariffState.currencyUnit + ')', 'tariffExtraHourlyRate' + index, 'text', String(service.extraHourlyRate ?? ''));
        extraHourlyRate.inputMode = 'numeric';
        extraHourlyRate.placeholder = 'پیش‌فرض: ۲۵٪ بیشتر از نرخ مؤثر ساعتی';
      }
      const exempt = tariffField(row, 'معاف از قفل سطح — ' + (tariffServiceLabels[id] || id),
        'tariffTierExempt' + index, 'checkbox', 'on');
      exempt.checked = service.exemptFromTierLock === true;
      let modeSelect = null;
      let seat7 = null;
      let seat9 = null;
      if (id === 'sofa_carpet_washing') {
        const modeWrap = adminElement('label', 'block text-sm', 'حالت قیمت‌گذاری مبل‌شویی');
        modeSelect = adminElement('select', tariffInputClass);
        modeSelect.id = 'tariffSofaMode' + index;
        [['', 'خاموش'], ['mattress_seat', 'حالت ب: تشک و نوع نشیمن'], ['units', 'حالت الف: واحد']].forEach(([value, text]) => {
          const option = adminElement('option', '', text);
          option.value = value;
          modeSelect.append(option);
        });
        modeSelect.value = service.pricingMode || '';
        modeWrap.append(modeSelect);
        row.append(modeWrap);
        const factors = service.seatFactors || { '7': 10000, '9': 13000 };
        seat7 = tariffField(row, 'ضریب نشیمن ۷ نفره (۱ = بدون تغییر)', 'tariffSofaSeat7_' + index, 'text', String(factors['7'] / 10000));
        seat9 = tariffField(row, 'ضریب نشیمن ۹ نفره (مثلاً ۱٫۳)', 'tariffSofaSeat9_' + index, 'text', String(factors['9'] / 10000));
      }
      let detergent = null;
      if (tariffDetergentServiceIds.has(id)) {
        const existing = service.surcharges.find((item) => item.optionId === 'detergent');
        detergent = tariffField(row, 'قیمت افزودنی پکیج مواد شوینده — ' + (tariffServiceLabels[id] || id) +
          ' (خالی یا صفر = این افزودنی برای این خدمت غیرفعال بماند)',
          'tariffDetergent' + index, 'text', existing ? String(existing.amount) : '');
        detergent.inputMode = 'numeric';
        detergent.autocomplete = 'off';
      }
      const readAdjustments = tariffAdjustmentFields(row, service, index, detergent ? 'detergent' : null);
      if (version.status === 'published') {
        row.append(adminElement('p', 'text-xs', exempt.checked ? 'معاف از قفل سطح' : 'مشمول قفل سطح'));
      }
      tariffAdjustments(row, service);
      rates.append(row);
      const readStairs = id === 'staircase_common_areas' ? staircaseFields(row, service, input, detergent) : null;
      return { id, input, exempt, modeSelect, seat7, seat9, detergent, readStairs, readAdjustments, minHours, minCharge, extraHourlyRate };
    });
    start.value = '';
    end.value = tariffLocalInput(version.validTo);
  }
  source.onchange = selectSource;
  source.value = tariffState.versions[tariffState.versions.length - 1].id;
  selectSource();
  editor.append(adminElement('p', 'text-xs text-slate-300', 'نرخ پایه، حداقل مدت و مبلغ خدمات ساعتی، معافیت سطح و قیمت پک شوینده قابل تغییرند. سایر شرایط از نسخه مبنا حفظ می‌شوند. هر شرکت می‌تواند قیمت متفاوتی برای افزودنی‌ها ثبت کند؛ این قیمت در هر نسخه تعرفه جدا تنظیم می‌شود.'));
  const save = adminElement('button', 'bg-sky-700 px-4 py-2 rounded-xl', 'ذخیره پیش‌نویس');
  save.id = 'tariffSave';
  save.type = 'button';
  save.onclick = () => {
    if (!start.value) {
      tariffMessage('تاریخ و ساعت شروع اعتبار را وارد کنید.', save.id);
      start.focus();
      return;
    }
    try {
      const version = JSON.parse(JSON.stringify(tariffState.versions.find((item) => item.id === source.value)));
      version.id = tariffUniqueId('tariff-');
      delete version.status;
      version.validFrom = tariffInstant(start.value);
      version.validTo = end.value ? tariffInstant(end.value) : null;
      for (const { id, input, exempt, modeSelect, seat7, seat9, detergent, readStairs, readAdjustments, minHours, minCharge, extraHourlyRate } of serviceInputs) {
        version.services[id].rate = tariffRate(input.value);
        if (minHours) {
          if (minHours.value.trim()) version.services[id].minQuantity = tariffRate(minHours.value);
          else delete version.services[id].minQuantity;
        }
        if (extraHourlyRate) {
          if (extraHourlyRate.value.trim()) version.services[id].extraHourlyRate = tariffRate(extraHourlyRate.value);
          else delete version.services[id].extraHourlyRate;
        }
        if (minCharge) {
          if (minCharge.value.trim()) version.services[id].minCharge = tariffRate(minCharge.value);
          else delete version.services[id].minCharge;
        }
        version.services[id].exemptFromTierLock = exempt.checked;
        const adjustments = readAdjustments();
        version.services[id].surcharges = adjustments.surcharges;
        version.services[id].factors = adjustments.factors;
        version.services[id].discounts = adjustments.discounts;
        if (detergent) {
          const surcharges = version.services[id].surcharges;
          const amount = detergent.value.trim() === '' ? 0 : tariffRate(detergent.value);
          if (amount > 0) surcharges.push({ id: 'detergent', optionId: 'detergent', amount });
        }
        if (readStairs) {
          const rates = readStairs();
          delete version.services[id].stairLabels;
          delete version.services[id].staircaseKey;
          delete version.services[id].staircaseRates;
          if (rates) {
            version.services[id].staircaseEnabled = true;
            version.services[id].staircaseRates = rates;
            version.services[id].rate = rates.baseRate;
          }
        }
        if (modeSelect) {
          const mode = modeSelect.value || null;
          version.services[id].pricingMode = mode;
          if (mode === 'mattress_seat') {
            version.services[id].seatFactors = {
              '7': tariffFactor(seat7.value, 'ضریب نشیمن'),
              '9': tariffFactor(seat9.value, 'ضریب نشیمن'),
            };
          } else {
            delete version.services[id].seatFactors;
          }
        }
      }
      beginAdminTariff('/api/admin/tariff-versions', { baseRevision: tariffState.revision, version }, 'پیش‌نویس ذخیره شد؛ هنوز منتشر نشده است.', save.id);
    } catch (error) { tariffMessage(error.message, save.id); }
  };
  editor.append(save);
  container.append(editor);

  const drafts = tariffState.versions.filter((version) => version.status === 'draft');
  if (!drafts.length) return;
  const publisher = adminElement('fieldset', 'bg-slate-800 rounded-xl p-4 space-y-3');
  publisher.append(adminElement('legend', 'font-bold', 'انتشار پیش‌نویس'));
  const draft = tariffVersionSelect(publisher, 'پیش‌نویس', 'tariffPublishVersion', drafts);
  const summary = adminElement('div', 'text-sm space-y-2');
  publisher.append(summary);
  const publishStart = tariffField(publisher, 'شروع انتشار (به وقت دستگاه شما)', 'tariffPublishFrom', 'datetime-local', '');
  const prior = tariffVersionSelect(publisher, 'تعرفه قبلی که در همین زمان پایان می‌یابد', 'tariffSupersede', tariffState.versions.filter((v) => v.status === 'published'));
  const none = adminElement('option', '', 'هیچ‌کدام؛ تعرفه قبلی تغییر نکند');
  none.value = '';
  prior.prepend(none);
  prior.value = '';
  function selectDraft() {
    const version = drafts.find((item) => item.id === draft.value);
    publishStart.value = tariffLocalInput(version.validFrom);
    summary.replaceChildren(adminElement('p', '', 'پایان اعتبار: ' + tariffDate(version.validTo)));
    for (const [id, service] of Object.entries(version.services)) {
      const row = adminElement('div', '', (tariffServiceLabels[id] || id) + ': ' + service.rate + ' ' + tariffState.currencyUnit + ' ' + tariffModelLabels[service.model]);
      row.append(adminElement('p', 'text-xs', service.exemptFromTierLock === true ? 'معاف از قفل سطح' : 'مشمول قفل سطح'));
      tariffAdjustments(row, service);
      summary.append(row);
    }
  }
  draft.value = drafts[drafts.length - 1].id;
  draft.onchange = selectDraft;
  selectDraft();
  const publish = adminElement('button', 'bg-emerald-700 px-4 py-2 rounded-xl', 'انتشار پیش‌نویس');
  publish.id = 'tariffPublish';
  publish.type = 'button';
  publish.onclick = () => {
    try {
      const version = drafts.find((item) => item.id === draft.value);
      const validFrom = tariffInstant(publishStart.value);
      if (Date.parse(validFrom) <= Date.now()) throw new Error('شروع انتشار را در آینده انتخاب کنید.');
      const previous = tariffState.versions.find((item) => item.id === prior.value);
      const lines = Object.entries(version.services).map(([id, service]) => {
        const old = previous && previous.services[id];
        return (tariffServiceLabels[id] || id) + ': ' + (old ? 'قبلی ' + old.rate + '، تازه ' : '') + service.rate + ' ' + tariffState.currencyUnit + ' ' + tariffModelLabels[service.model];
      });
      const confirmation = 'انتشار از ' + tariffDate(validFrom) + ' (زمان دستگاه شما)\n' + lines.join('\n') +
        '\n' + (previous ? 'اعتبار تعرفه ' + previous.id + ' در همین زمان پایان می‌یابد.' : 'تعرفه قبلی تغییر نمی‌کند.') + '\nتأیید می‌کنید؟';
      if (!window.confirm(confirmation)) return;
      beginAdminTariff('/api/admin/tariff-versions/' + encodeURIComponent(version.id) + '/publish', {
        baseRevision: tariffState.revision, validFrom, validTo: version.validTo,
        supersede: previous ? { versionId: previous.id, validTo: validFrom } : null,
      }, 'پیش‌نویس منتشر شد. تعرفه از زمان تعیین‌شده مؤثر خواهد بود.', publish.id);
    } catch (error) { tariffMessage(error.message, publish.id); }
  };
  publisher.append(publish);
  container.append(publisher);
}

function beginAdminTariff(path, body, successMessage, buttonId) {
  if (tariffBusy || tariffBlocked || tariffAttempt) return;
  tariffAttempt = { path, body: { ...body, requestId: tariffUniqueId('admin-') }, successMessage, buttonId };
  retryAdminTariff();
}

async function retryAdminTariff() {
  if (tariffBusy || !tariffAttempt) return;
  tariffBusy = true;
  tariffControls();
  const attempt = tariffAttempt;
  tariffMessage('در حال ارسال درخواست…', attempt.buttonId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    if (!(await ensureAdmin())) {
      tariffMessage('برای بررسی نتیجه، ابتدا وارد حساب مدیر شوید و «بررسی نتیجه تلاش قبلی» را بزنید.', attempt.buttonId);
      return;
    }
    const response = await fetch(attempt.path, {
      method: 'POST', headers: adminHeaders(), body: JSON.stringify(attempt.body), signal: controller.signal,
    });
    if (response.status === 401) {
      adminToken = '';
      sessionStorage.removeItem('paksho_admin_token');
      tariffMessage('نشست مدیر پایان یافته است. برای ورود و بررسی همان تلاش، دوباره بررسی نتیجه را بزنید.');
      return;
    }
    const data = await response.json();
    if (!response.ok || !data.success) {
      if (data.code === 'IO_FAILED' || response.status >= 500) throw new Error('نتیجه ذخیره قطعی نیست.');
      tariffAttempt = null;
      tariffBlocked = true;
      tariffMessage(tariffError(data.code) + ' پیش از تلاش تازه، بازخوانی کنید.');
      return;
    }
    tariffAttempt = null;
    tariffBusy = false;
    await loadAdminTariff();
    const reloadFeedback = tariffState ? '' : ' ' + document.getElementById('tariffMessage').textContent;
    tariffMessage(attempt.successMessage + reloadFeedback, attempt.buttonId);
  } catch {
    tariffMessage('نتیجه ثبت مشخص نیست. با «بررسی نتیجه تلاش قبلی» همان درخواست را دوباره بررسی کنید.');
  } finally {
    clearTimeout(timeout);
    tariffBusy = false;
    tariffControls();
  }
}
