(() => {
  'use strict';
  let state = { data: null, items: [] };
  const byId = id => document.getElementById(id);
  const statusLabels = {
    PENDING_REVIEW: 'در انتظار بررسی تصویر',
    PRELIMINARY_APPROVED: 'تصویر اولیه تأیید شد؛ اصل دریافت نشده',
    IN_TRANSIT: 'اصل سفته در مسیر پستی',
    PENDING_VERIFICATION: 'در انتظار استعلام دستی سفته الکترونیکی',
    APPROVED: '\u0636\u0645\u0627\u0646\u062a \u062a\u0623\u06cc\u06cc\u062f \u0646\u0647\u0627\u06cc\u06cc \u0634\u062f',
    ORIGINAL_RECEIVED: 'اصل سفته دریافت شده',
    VERIFIED: 'سفته الکترونیکی در مرجع رسمی تأیید شده',
    REJECTED: 'رد شده',
    RETURNED: 'مسترد یا آزاد شده',
  };
  async function adminRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { ...adminHeaders(), ...(options.headers || {}) },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('نشست مدیر منقضی شده است؛ دوباره وارد شوید.');
    if (!response.ok || !data.success) throw new Error(data.message || 'عملیات انجام نشد.');
    return data;
  }
  function setMessage(id, message, bad = false) {
    const element = byId(id);
    if (!element) return;
    element.textContent = message || '';
    element.className = bad ? 'text-sm text-rose-300' : 'text-sm text-amber-300';
  }
  function actionButton(label, action, color = 'bg-sky-700') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = color + ' px-3 py-2 rounded-xl text-sm';
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }
  async function loadAdminWorkerCompliance() {
    setMessage('workerGuaranteesMessage', 'در حال بارگذاری…');
    try {
      const [settings, guarantees] = await Promise.all([
        adminRequest('/api/admin/worker-compliance/settings'),
        adminRequest('/api/admin/worker-compliance'),
      ]);
      state.data = settings.data;
      state.items = guarantees.items || [];
      const currentSettings = state.data.settings || {};
      byId('workerGuaranteeAmount').value = currentSettings.guaranteeAmount || '';
      byId('workerGuaranteeCurrency').value = currentSettings.currencyUnit || 'تومان';
      byId('workerGuaranteeOwnerApproved').checked = !!currentSettings.ownerApproved;
      byId('workerGuaranteeOwnerApprovalNote').value = currentSettings.ownerApprovalNote || '';
      byId('workerAgreementLegalReviewed').checked = false;
      byId('workerAgreementOwnerApproved').checked = false;
      byId('workerAgreementApprovalNote').value = '';
      const draft = state.data.draft;
      byId('workerAgreementEditor').value = draft?.content || state.data.templateForNext || '';
      byId('workerAgreementVersion').textContent = draft
        ? 'پیش‌نویس نسخه ' + draft.version + ' · ویرایش ' + draft.revision + ' · ذخیره‌شده در ' + draft.updatedAt
        : state.data.current
          ? 'نسخه منتشرشده: ' + state.data.current.version + ' · انتشار: ' + state.data.current.publishedAt + ' · برای تغییر، متن را ویرایش و پیش‌نویس جدید ذخیره کنید.'
          : 'هنوز قراردادی منتشر نشده است؛ متن پیش‌فرض در ویرایشگر آماده است.';
      renderAgreementVersions(state.data.versions || []);
      setMessage('workerGuaranteeSettingsMessage', currentSettings.configured
        ? 'مبلغ جاری: ' + Number(currentSettings.guaranteeAmount).toLocaleString('fa-IR') + ' ' + currentSettings.currencyUnit + ' · نسخه تنظیم ' + currentSettings.version
        : 'مبلغ ضمانت هنوز تعیین نشده است؛ انتشار قرارداد تا تعیین مبلغ ممکن نیست.');
      renderGuarantees();
      setMessage('workerGuaranteesMessage', state.items.length ? state.items.length + ' درخواست ضمانت ثبت شده است.' : 'هنوز درخواست ضمانتی ثبت نشده است.');
      setMessage('workerAgreementMessage', '');
    } catch (error) {
      setMessage('workerGuaranteesMessage', error.message || 'بارگذاری انجام نشد.', true);
    }
  }
  function renderAgreementVersions(versions) {
    const list = byId('workerAgreementVersions');
    list.replaceChildren();
    byId('workerAgreementHistory').classList.add('hidden');
    for (const version of versions) {
      const item = document.createElement('li');
      item.className = 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-600 bg-slate-800 p-3';
      const label = document.createElement('span');
      label.className = 'text-sm text-slate-200';
      label.textContent = 'نسخه ' + version.version + ' · ' + (version.status === 'PUBLISHED' ? 'منتشرشده' : version.status === 'ARCHIVED' ? 'بایگانی' : 'پیش‌نویس')
        + (version.publishedAt ? ' · ' + version.publishedAt : '')
        + (version.guaranteeAmount ? ' · ضمانت ' + Number(version.guaranteeAmount).toLocaleString('fa-IR') + ' ' + version.currencyUnit : '');
      const view = actionButton('مشاهده متن نسخه', async () => {
        try {
          const result = await adminRequest('/api/admin/worker-compliance/agreements/' + version.version);
          byId('workerAgreementHistoryTitle').textContent = 'متن نسخه ' + result.agreement.version + ' · ' + (result.agreement.status === 'ARCHIVED' ? 'بایگانی' : result.agreement.status === 'PUBLISHED' ? 'منتشرشده' : 'پیش‌نویس');
          byId('workerAgreementHistoryContent').value = result.agreement.content;
          byId('workerAgreementHistory').classList.remove('hidden');
        } catch (error) { setMessage('workerAgreementMessage', error.message, true); }
      }, 'bg-slate-700');
      item.append(label, view);
      list.append(item);
    }
  }
  async function saveAdminWorkerGuaranteeSettings() {
    if (!state.data?.settings) return;
    const amount = Number(byId('workerGuaranteeAmount').value);
    const currencyUnit = byId('workerGuaranteeCurrency').value;
    if (!Number.isSafeInteger(amount) || amount < 1) return setMessage('workerGuaranteeSettingsMessage', 'مبلغ معتبر و بزرگ‌تر از صفر وارد کنید.', true);
    const previous = state.data.settings;
    if (previous.configured && (amount !== previous.guaranteeAmount || currencyUnit !== previous.currencyUnit)
      && !window.confirm('تغییر مبلغ ضمانت، قرارداد جاری و ضمانت‌هایی را که با مبلغ قبلی ثبت شده‌اند از اعتبار دریافت سفارش خارج می‌کند تا نسخه جدید قرارداد پذیرفته و ضمانت متناسب تأیید شود. ادامه می‌دهید؟')) return;
    try {
      await adminRequest('/api/admin/worker-compliance/settings', {
        method: 'PUT',
        body: JSON.stringify({ expectedVersion: state.data.settings.version, guaranteeAmount: amount, currencyUnit, ownerApproved: byId('workerGuaranteeOwnerApproved').checked, ownerApprovalNote: byId('workerGuaranteeOwnerApprovalNote').value.trim() }),
      });
      setMessage('workerGuaranteeSettingsMessage', 'مبلغ ضمانت ذخیره شد. برای اثرگذاری روی قرارداد، نسخه جدید آن را منتشر کنید.');
      await loadAdminWorkerCompliance();
    } catch (error) { setMessage('workerGuaranteeSettingsMessage', error.message, true); }
  }
  async function saveAdminWorkerAgreementDraft() {
    if (!state.data) return;
    const expectedRevision = state.data.draft?.revision || 0;
    const content = byId('workerAgreementEditor').value;
    try {
      await adminRequest('/api/admin/worker-compliance/agreements/draft', {
        method: 'PUT', body: JSON.stringify({ expectedRevision, content }),
      });
      setMessage('workerAgreementMessage', 'پیش‌نویس ذخیره شد؛ هنوز برای متخصصان منتشر نشده است.');
      await loadAdminWorkerCompliance();
    } catch (error) { setMessage('workerAgreementMessage', error.message, true); }
  }
  async function publishAdminWorkerAgreement() {
    const draft = state.data?.draft;
    if (!draft) return setMessage('workerAgreementMessage', 'ابتدا متن را ویرایش و پیش‌نویس را ذخیره کنید.', true);
    const legalReviewed = byId('workerAgreementLegalReviewed').checked;
    const ownerApproved = byId('workerAgreementOwnerApproved').checked;
    const approvalNote = byId('workerAgreementApprovalNote').value.trim();
    if (!legalReviewed || !ownerApproved || approvalNote.length < 5) {
      return setMessage('workerAgreementMessage', '\u0628\u0631\u0627\u06cc \u0627\u0646\u062a\u0634\u0627\u0631\u060c \u062a\u0623\u06cc\u06cc\u062f \u0635\u0631\u06cc\u062d \u0628\u0631\u0631\u0633\u06cc \u062d\u0642\u0648\u0642\u06cc\u060c \u062a\u0623\u06cc\u06cc\u062f \u0645\u0627\u0644\u06a9 \u0648 \u06cc\u0627\u062f\u062f\u0627\u0634\u062a \u0645\u0633\u062a\u0646\u062f \u0627\u0644\u0632\u0627\u0645\u06cc \u0627\u0633\u062a.', true);
    }
    if (!window.confirm('نسخه جدید قرارداد منتشر شود؟ همه متخصصان برای دریافت سفارش باید نسخه جدید را دوباره بپذیرند.')) return;
    try {
      await adminRequest('/api/admin/worker-compliance/agreements/draft/publish', {
        method: 'POST', body: JSON.stringify({ expectedRevision: draft.revision, legalReviewed, ownerApproved, approvalNote }),
      });
      setMessage('workerAgreementMessage', 'نسخه جدید قرارداد منتشر شد. پذیرش مجدد برای همه متخصصان لازم است.');
      await loadAdminWorkerCompliance();
    } catch (error) { setMessage('workerAgreementMessage', error.message, true); }
  }
  async function showGuaranteeDocument(item, container) {
    try {
      const response = await fetch('/api/admin/workers/' + encodeURIComponent(item.workerId)
        + '/guarantees/' + encodeURIComponent(item.id) + '/document', { headers: adminHeaders(), cache: 'no-store' });
      if (!response.ok) throw new Error('دریافت تصویر انجام نشد.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const image = document.createElement('img');
      image.src = url; image.alt = 'تصویر سفته کاغذی';
      image.style.cssText = 'display:block;max-width:100%;max-height:420px;margin:12px auto;border-radius:12px;background:#fff';
      image.addEventListener('load', () => setTimeout(() => URL.revokeObjectURL(url), 120000), { once: true });
      container.replaceChildren(image);
    } catch (error) { const p = document.createElement('p'); p.textContent = error.message; container.append(p); }
  }
  async function decide(item, decision, extra = {}) {
    try {
      await adminRequest('/api/admin/workers/' + encodeURIComponent(item.workerId)
        + '/guarantees/' + encodeURIComponent(item.id) + '/decision', {
          method: 'PUT', body: JSON.stringify({ decision, ...extra }),
        });
      await loadAdminWorkerCompliance();
    } catch (error) {
      setMessage('workerGuaranteesMessage', error.message, true);
    }
  }
  function renderGuarantees() {
    const list = byId('workerGuaranteesList');
    list.replaceChildren();
    for (const item of state.items) {
      const card = document.createElement('li');
      card.className = 'rounded-xl border border-slate-600 bg-slate-800 p-4 space-y-3';
      const heading = document.createElement('h4');
      heading.className = 'font-bold text-center';
      heading.textContent = (item.workerName || 'متخصص') + ' · ' + (item.workerPhone || '');
      card.append(heading);
      const detail = document.createElement('p');
      detail.className = 'text-sm text-slate-300 text-center';
      const method = item.method === 'PAPER' ? 'سفته کاغذی' : 'سفته الکترونیکی';
      detail.textContent = method + ' · ' + Number(item.amount).toLocaleString('fa-IR') + ' ' + item.currencyUnit
        + ' · ' + (statusLabels[item.status] || item.status)
        + (item.deliveryMethod === 'POST' ? ' · پست' : item.deliveryMethod === 'IN_PERSON' ? ' · تحویل حضوری' : '')
        + (item.trackingCode ? ' · رهگیری: ' + item.trackingCode : '')
        + (item.electronicProvider ? ' · مرجع: ' + item.electronicProvider : '')
        + (item.electronicReference ? ' · شناسه: ' + item.electronicReference : '')
        + (item.agreementAccepted ? ' · قرارداد نسخه ' + item.agreementVersion + ' در ' + item.agreementAcceptedAt + ' پذیرفته شده' : ' · قرارداد جاری پذیرفته نشده')
        + (item.verificationReference ? ' · شناسه استعلام: ' + item.verificationReference : '')
        + (item.receiptNumber ? ' · رسید: ' + item.receiptNumber : '');
      card.append(detail);
      const notes = document.createElement('p');
      notes.className = 'text-xs text-amber-200 text-center';
      notes.textContent = (item.reviewNote || '') + (item.eligible ? ' · مجاز به دریافت سفارش' : ' · هنوز مجاز به دریافت سفارش نیست');
      card.append(notes);
      const actions = document.createElement('div');
      actions.className = 'admin-actions';
      if (item.method === 'PAPER' && item.hasDocument) {
        const preview = document.createElement('div');
        preview.className = 'w-full';
        actions.append(actionButton('مشاهده تصویر سفته', () => void showGuaranteeDocument(item, preview)));
        card.append(actions, preview);
      } else card.append(actions);
      if (item.status === 'PENDING_REVIEW' && item.method === 'PAPER') {
        actions.append(actionButton('تأیید اولیه تصویر', () => {
          if (window.confirm('فقط تصویر بررسی می‌شود؛ این اقدام به معنی دریافت اصل سفته نیست. ادامه می‌دهید؟')) void decide(item, 'PRELIMINARY_APPROVED');
        }, 'bg-sky-700'));
      }
      if (item.status === 'PENDING_VERIFICATION' && item.method === 'ELECTRONIC') {
        actions.append(actionButton('تأیید پس از استعلام رسمی', () => {
          if (!window.confirm('آیا شناسه را در مرجع رسمی صادرکننده بررسی و با مشخصات متخصص تطبیق داده‌اید؟')) return;
          const verificationReference = window.prompt('شناسه یا مرجع قابل پیگیری استعلام رسمی را وارد کنید:');
          if (!verificationReference || verificationReference.trim().length < 4) return;
          const note = window.prompt('توضیح ثبت‌شده درباره نتیجه بررسی:');
          if (!note || note.trim().length < 4) return;
          void decide(item, 'VERIFIED', { verifiedOnOfficialPlatform: true, verificationReference: verificationReference.trim(), note: note.trim() });
        }, 'bg-emerald-700'));
      }
      if (item.method === 'PAPER' && ['PRELIMINARY_APPROVED', 'IN_TRANSIT'].includes(item.status)) {
        actions.append(actionButton('ثبت دریافت اصل سفته', () => {
          const note = window.prompt('محل و زمان دریافت اصل سفته را ثبت کنید:');
          if (!note || note.trim().length < 4) return;
          void decide(item, 'ORIGINAL_RECEIVED', { note: note.trim() });
        }, 'bg-emerald-700'));
      }
      if (['PENDING_REVIEW', 'PENDING_VERIFICATION', 'PRELIMINARY_APPROVED', 'IN_TRANSIT'].includes(item.status)) {
        actions.append(actionButton('رد درخواست', () => {
          const note = window.prompt('علت رد درخواست را ثبت کنید:');
          if (!note || note.trim().length < 4) return;
          void decide(item, 'REJECTED', { note: note.trim() });
        }, 'bg-rose-700'));
      }
      if (['ORIGINAL_RECEIVED', 'VERIFIED'].includes(item.status)) {
        actions.append(actionButton('\u062a\u0623\u06cc\u06cc\u062f \u0646\u0647\u0627\u06cc\u06cc \u0636\u0645\u0627\u0646\u062a', () => {
          const note = window.prompt('\u0645\u0628\u0646\u0627\u06cc \u062a\u0623\u06cc\u06cc\u062f \u0646\u0647\u0627\u06cc\u06cc \u0631\u0627 \u062b\u0628\u062a \u06a9\u0646\u06cc\u062f:');
          if (!note || note.trim().length < 4) return;
          if (window.confirm('\u067e\u0633 \u0627\u0632 \u062a\u06a9\u0645\u06cc\u0644 \u0628\u0631\u0631\u0633\u06cc \u0648 \u062b\u0628\u062a \u0645\u062f\u0627\u0631\u06a9\u060c \u0636\u0645\u0627\u0646\u062a \u0628\u0631\u0627\u06cc \u062f\u0631\u06cc\u0627\u0641\u062a \u0633\u0641\u0627\u0631\u0634 \u0641\u0639\u0627\u0644 \u0645\u06cc\u200c\u0634\u0648\u062f. \u0627\u062f\u0627\u0645\u0647 \u0645\u06cc\u200c\u062f\u0647\u06cc\u062f\u061f')) void decide(item, 'APPROVED', { note: note.trim() });
        }, 'bg-emerald-700'));
      }
      if (item.status === 'APPROVED') {
        actions.append(actionButton('ثبت استرداد / آزادسازی', () => {
          const note = window.prompt('توضیح و علت استرداد یا آزادسازی ضمانت:');
          if (!note || note.trim().length < 4) return;
          if (window.confirm('استرداد یا آزادسازی ضمانت ثبت شود؟ دسترسی دریافت سفارش این متخصص تا ارائه ضمانت جدید متوقف می‌شود.')) void decide(item, 'RETURNED', { note: note.trim() });
        }, 'bg-amber-700'));
      }
      list.append(card);
    }
  }
  window.loadAdminWorkerCompliance = loadAdminWorkerCompliance;
  window.saveAdminWorkerGuaranteeSettings = saveAdminWorkerGuaranteeSettings;
  window.saveAdminWorkerAgreementDraft = saveAdminWorkerAgreementDraft;
  window.publishAdminWorkerAgreement = publishAdminWorkerAgreement;
})();
