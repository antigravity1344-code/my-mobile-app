'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createWorkerCompliance } = require('./workerCompliance');

function fixture(filename = ':memory:') {
  const database = new DatabaseSync(filename);
  const transaction = fn => {
    database.exec('BEGIN IMMEDIATE');
    try { const result = fn(); database.exec('COMMIT'); return result; }
    catch (error) { database.exec('ROLLBACK'); throw error; }
  };
  try {
    return { database, compliance: createWorkerCompliance({ database, transaction }) };
  } catch (error) {
    database.close();
    throw error;
  }
}

function completeDraft(compliance) {
  const draft = compliance.readAgreementAdmin().draft;
  const content = draft.content
    .replaceAll('{{COMPANY_LEGAL_NAME}}', 'Paksho Test Company')
    .replaceAll('{{COMPANY_REGISTRATION_ID}}', 'TEST-REG-001')
    .replaceAll('{{COMPANY_ADDRESS}}', 'Test Address')
    .replaceAll('{{COMPANY_CONTACT}}', 'test@example.invalid')
    .replaceAll('{{GUARANTEE_ENFORCEMENT_TERMS}}', 'Only documented legal claims may be pursued.')
    .replaceAll('{{GUARANTEE_RETURN_TERMS}}', 'The guarantee is returned after final settlement.');
  const saved = compliance.saveDraft({ expectedRevision: draft.revision, content }, 'admin');
  assert.equal(saved.code, 'ok');
  return saved.draft;
}

function configureAndPublish(compliance, amount = 250000) {
  const settings = compliance.settingsView();
  assert.equal(compliance.saveSettings({ expectedVersion: settings.version, guaranteeAmount: amount, currencyUnit: '\u062a\u0648\u0645\u0627\u0646' , ownerApproved: true, ownerApprovalNote: 'Owner approved guarantee amount.'}, 'admin').code, 'ok');
  const draft = completeDraft(compliance);
  const published = compliance.publishDraft({ expectedRevision: draft.revision, legalReviewed: true, ownerApproved: true, approvalNote: 'Test note' }, 'admin');
  assert.equal(published.code, 'ok');
  assert.ok(published.current.content.includes('250,000'));
  assert.equal(published.current.content.includes('{{'), false);
  return published.current;
}

function accept(compliance, workerId, agreement) {
  return compliance.acceptAgreement(workerId, { version: agreement.version, contentHash: agreement.contentHash, accepted: true });
}

test('default agreement is seeded as a non-live editable draft and cannot publish without an explicit guarantee amount', () => {
  const { database, compliance } = fixture();
  try {
    const admin = compliance.readAgreementAdmin();
    assert.equal(admin.current, null);
    assert.equal(admin.draft.version, 1);
    assert.match(admin.draft.content, /پیش‌نویس اولیه/);
    assert.equal(admin.settings.configured, false);
    assert.equal(compliance.publishDraft({ expectedRevision: 1, legalReviewed: true, ownerApproved: true, approvalNote: 'Test note' }, 'admin').code, 'guarantee-amount-required');
    const saved = compliance.saveSettings({ expectedVersion: 0, guaranteeAmount: 250000, currencyUnit: '\u062a\u0648\u0645\u0627\u0646' , ownerApproved: true, ownerApprovalNote: 'Owner approved guarantee amount.'}, 'admin');
    assert.equal(saved.code, 'ok');
    const completedDraft = completeDraft(compliance);
    const published = compliance.publishDraft({ expectedRevision: completedDraft.revision, legalReviewed: true, ownerApproved: true, approvalNote: 'Test note' }, 'admin');
    assert.equal(published.code, 'ok');
    assert.equal(published.current.version, 1);
    assert.match(published.current.content, /250,000 تومان/);
    assert.match(published.current.contentHash, /^[a-f0-9]{64}$/);
  } finally { database.close(); }
});

test('contract acceptance is tied to exact published version and hash; publishing a new version requires re-acceptance', () => {
  const { database, compliance } = fixture();
  try {
    const first = configureAndPublish(compliance);
    assert.equal(accept(compliance, 'worker-1', first).code, 'ok');
    assert.equal(accept(compliance, 'worker-1', first).code, 'duplicate');
    const admin = compliance.readAgreementAdmin();
    const draft = compliance.saveDraft({ expectedRevision: 0, content: admin.templateForNext + '\\n\\nبند تکمیلی مدیر.' }, 'admin');
    assert.equal(draft.code, 'ok');
    assert.equal(compliance.saveDraft({ expectedRevision: 0, content: admin.templateForNext }, 'admin').code, 'stale');
    const completedDraft = completeDraft(compliance);
    const next = compliance.publishDraft({ expectedRevision: completedDraft.revision, legalReviewed: true, ownerApproved: true, approvalNote: 'Legal review and owner approval recorded.' }, 'admin');
    assert.equal(next.code, 'ok');
    assert.equal(next.current.version, 2);
    assert.equal(compliance.workerView('worker-1').agreementAccepted, false);
    assert.equal(accept(compliance, 'worker-1', first).code, 'stale');
    assert.equal(accept(compliance, 'worker-1', next.current).code, 'ok');
  } finally { database.close(); }
});

test('reopening persistent storage preserves published agreements, acceptances, and audit history', t => {
  const directory = mkdtempSync(join(tmpdir(), 'paksho-worker-contract-restart-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'contracts.sqlite');
  const workerId = 'worker-restart';
  const snapshot = ({ database, compliance }) => ({
    admin: compliance.readAgreementAdmin(),
    archived: compliance.getAgreementVersion(1),
    worker: compliance.workerView(workerId),
    acceptances: database.prepare('SELECT * FROM worker_agreement_acceptances WHERE workerId=? ORDER BY version').all(workerId),
    audit: compliance.auditForWorker(workerId),
  });

  const firstRun = fixture(filename);
  let beforeRestart;
  try {
    const { compliance } = firstRun;
    const first = configureAndPublish(compliance);
    assert.equal(compliance.enrollWorker(workerId, 'admin').code, 'ok');
    assert.equal(accept(compliance, workerId, first).code, 'ok');

    const draft = compliance.saveDraft({
      expectedRevision: 0,
      content: compliance.readAgreementAdmin().templateForNext,
    }, 'admin');
    assert.equal(draft.code, 'ok');
    const second = compliance.publishDraft({
      expectedRevision: draft.draft.revision,
      legalReviewed: true,
      ownerApproved: true,
      approvalNote: 'Test approval of second agreement.',
    }, 'admin');
    assert.equal(second.code, 'ok');
    assert.equal(accept(compliance, workerId, second.current).code, 'ok');

    beforeRestart = snapshot(firstRun);
    assert.equal(beforeRestart.admin.draft, null);
    assert.equal(beforeRestart.admin.current.version, 2);
    assert.equal(beforeRestart.archived.status, 'ARCHIVED');
    assert.equal(beforeRestart.worker.agreementAccepted, true);
    assert.deepEqual(beforeRestart.acceptances.map(row => row.version), [1, 2]);
  } finally {
    firstRun.database.close();
  }

  const restarted = fixture(filename);
  try {
    assert.deepEqual(snapshot(restarted), beforeRestart);
    const next = restarted.compliance.saveDraft({
      expectedRevision: 0,
      content: beforeRestart.admin.templateForNext,
    }, 'admin');
    assert.equal(next.code, 'ok');
    assert.equal(next.draft.version, 3);
  } finally {
    restarted.database.close();
  }
});

test('paper guarantee requires current accepted contract, preliminary image approval and actual receipt before order eligibility', () => {
  const { database, compliance } = fixture();
  try {
    const agreement = configureAndPublish(compliance);
    compliance.enrollWorker('worker-2', 'admin');
    const documentId = 'wd_' + 'a'.repeat(32);
    assert.equal(compliance.createPaperGuarantee('worker-2', { documentId, deliveryMethod: 'POST' }).code, 'agreement-required');
    assert.equal(accept(compliance, 'worker-2', agreement).code, 'ok');
    const submitted = compliance.createPaperGuarantee('worker-2', { documentId, deliveryMethod: 'POST' });
    assert.equal(submitted.code, 'ok');
    assert.equal(submitted.guarantee.status, 'PENDING_REVIEW');
    assert.equal(compliance.isEligible('worker-2'), false);
    assert.equal(compliance.decideGuarantee('worker-2', submitted.guarantee.id, { decision: 'ORIGINAL_RECEIVED', note: 'قبل از بررسی اولیه' }, 'admin').code, 'invalid-transition');
    const prelim = compliance.decideGuarantee('worker-2', submitted.guarantee.id, { decision: 'PRELIMINARY_APPROVED' }, 'admin');
    assert.equal(prelim.code, 'ok');
    assert.equal(prelim.guarantee.status, 'PRELIMINARY_APPROVED');
    const tracking = compliance.updateTracking('worker-2', { trackingCode: '1234567890123', expectedUpdatedAt: prelim.guarantee.updatedAt });
    assert.equal(tracking.code, 'ok');
    assert.equal(tracking.guarantee.status, 'IN_TRANSIT');
    assert.equal(compliance.updateTracking('worker-2', { trackingCode: '9876543210123', expectedUpdatedAt: prelim.guarantee.updatedAt }).code, 'stale');
    const received = compliance.decideGuarantee('worker-2', submitted.guarantee.id, { decision: 'ORIGINAL_RECEIVED', note: 'اصل سفته در دفتر دریافت شد.' }, 'admin');
    assert.equal(received.code, 'ok');
    assert.equal(received.guarantee.status, 'ORIGINAL_RECEIVED');
    assert.match(received.guarantee.receiptNumber, /^PKS-/);
    assert.equal(compliance.decideGuarantee('worker-2', submitted.guarantee.id, { decision: 'APPROVED', note: 'Final paper guarantee approved.' }, 'admin').code, 'ok');
    assert.equal(compliance.isEligible('worker-2'), true);
    assert.equal(compliance.decideGuarantee('worker-2', submitted.guarantee.id, { decision: 'RETURNED', note: 'تسویه کامل و سفته مسترد شد.' }, 'admin').code, 'ok');
    assert.equal(compliance.isEligible('worker-2'), false);
  } finally { database.close(); }
});

test('paper hand-delivery cannot become eligible until an administrator records receipt of the original', () => {
  const { database, compliance } = fixture();
  try {
    const agreement = configureAndPublish(compliance);
    compliance.enrollWorker('worker-3', 'admin');
    accept(compliance, 'worker-3', agreement);
    const submitted = compliance.createPaperGuarantee('worker-3', { documentId: 'wd_' + 'b'.repeat(32), deliveryMethod: 'IN_PERSON' });
    assert.equal(submitted.code, 'ok');
    const prelim = compliance.decideGuarantee('worker-3', submitted.guarantee.id, { decision: 'PRELIMINARY_APPROVED' }, 'admin');
    assert.equal(prelim.guarantee.status, 'PRELIMINARY_APPROVED');
    assert.equal(compliance.isEligible('worker-3'), false);
    assert.equal(compliance.decideGuarantee('worker-3', submitted.guarantee.id, { decision: 'ORIGINAL_RECEIVED', note: 'اصل سفته حضوری تحویل شد.' }, 'admin').code, 'ok');
    assert.equal(compliance.decideGuarantee('worker-3', submitted.guarantee.id, { decision: 'APPROVED', note: 'Final paper guarantee approved.' }, 'admin').code, 'ok');
    assert.equal(compliance.isEligible('worker-3'), true);
  } finally { database.close(); }
});

test('electronic guarantee is never auto-verified; administrator must affirm official-platform verification with reference and note', () => {
  const { database, compliance } = fixture();
  try {
    const agreement = configureAndPublish(compliance);
    compliance.enrollWorker('worker-4', 'admin');
    accept(compliance, 'worker-4', agreement);
    const submitted = compliance.createElectronicGuarantee('worker-4', { provider: 'سامانه صادرکننده رسمی', referenceId: 'ESNOTE-123456' });
    assert.equal(submitted.code, 'ok');
    assert.equal(submitted.guarantee.status, 'PENDING_VERIFICATION');
    assert.equal(compliance.isEligible('worker-4'), false);
    assert.equal(compliance.decideGuarantee('worker-4', submitted.guarantee.id, {
      decision: 'VERIFIED', verifiedOnOfficialPlatform: false, verificationReference: 'REF-12345', note: 'بررسی شد.',
    }, 'admin').code, 'official-verification-required');
    assert.equal(compliance.decideGuarantee('worker-4', submitted.guarantee.id, {
      decision: 'VERIFIED', verifiedOnOfficialPlatform: true, verificationReference: 'REF-12345', verificationSource: 'official-registry', note: 'شناسه در مرجع رسمی مشاهده و تطبیق شد.',
    }, 'admin').code, 'ok');
    assert.equal(compliance.decideGuarantee('worker-4', submitted.guarantee.id, { decision: 'APPROVED', note: 'Final electronic guarantee approved.' }, 'admin').code, 'ok');
    assert.equal(compliance.isEligible('worker-4'), true);
  } finally { database.close(); }
});

test('changing guarantee amount invalidates the old agreement and requires a newly published version and acceptance', () => {
  const { database, compliance } = fixture();
  try {
    const first = configureAndPublish(compliance, 250000);
    accept(compliance, 'worker-5', first);
    compliance.enrollWorker('worker-5', 'admin');
    const settings = compliance.settingsView();
    assert.equal(compliance.saveSettings({ expectedVersion: settings.version, guaranteeAmount: 300000, currencyUnit: '\u062a\u0648\u0645\u0627\u0646' , ownerApproved: true, ownerApprovalNote: 'Owner approved guarantee amount.'}, 'admin').code, 'ok');
    assert.equal(compliance.workerView('worker-5').agreementMatchesSettings, false);
    assert.equal(compliance.createElectronicGuarantee('worker-5', { provider: 'بانک', referenceId: 'NOTE-998877' }).code, 'agreement-unavailable');
    const admin = compliance.readAgreementAdmin();
    assert.equal(compliance.saveDraft({ expectedRevision: 0, content: admin.templateForNext }, 'admin').code, 'ok');
    const next = compliance.publishDraft({ expectedRevision: 1 , legalReviewed: true, ownerApproved: true, approvalNote: 'Legal review and owner approval recorded.' }, 'admin');
    assert.equal(next.code, 'ok');
    assert.match(next.current.content, /300,000 تومان/);
    assert.equal(compliance.workerView('worker-5').agreementAccepted, false);
    assert.equal(accept(compliance, 'worker-5', next.current).code, 'ok');
  } finally { database.close(); }
});

test('guarantee submissions cannot be duplicated while an application is pending and audit rows are immutable', () => {
  const { database, compliance } = fixture();
  try {
    const agreement = configureAndPublish(compliance);
    compliance.enrollWorker('worker-6', 'admin');
    accept(compliance, 'worker-6', agreement);
    const first = compliance.createElectronicGuarantee('worker-6', { provider: 'بانک', referenceId: 'NOTE-12345' });
    assert.equal(first.code, 'ok');
    assert.equal(compliance.createPaperGuarantee('worker-6', { documentId: 'wd_' + 'c'.repeat(32), deliveryMethod: 'IN_PERSON' }).code, 'already-pending');
    assert.throws(() => database.prepare('UPDATE worker_agreement_acceptances SET contentHash=?').run('0'.repeat(64)), /immutable/);
    assert.throws(() => database.prepare('DELETE FROM worker_compliance_events').run(), /immutable/);
    assert.equal(compliance.listGuarantees()[0].hasDocument, false);
    assert.equal(Object.hasOwn(compliance.listGuarantees()[0], 'documentId'), false);
  } finally { database.close(); }
});
