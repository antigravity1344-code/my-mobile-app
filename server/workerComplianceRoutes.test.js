'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestHarness } = require('./testAuthHarness');

function completeAgreement(content) {
  return content
    .replaceAll('{{COMPANY_LEGAL_NAME}}', 'Paksho Test Company')
    .replaceAll('{{COMPANY_REGISTRATION_ID}}', 'TEST-REG-001')
    .replaceAll('{{COMPANY_ADDRESS}}', 'Test Address')
    .replaceAll('{{COMPANY_CONTACT}}', 'test@example.invalid')
    .replaceAll('{{GUARANTEE_ENFORCEMENT_TERMS}}', 'Only documented legal claims may be pursued.')
    .replaceAll('{{GUARANTEE_RETURN_TERMS}}', 'The guarantee is returned after final settlement.');
}

test('approved worker cannot receive new orders before contract acceptance and approved paper guarantee; version changes require re-acceptance', async t => {
  const harness = createTestHarness('paksho-worker-compliance-http-', { enforceWorkerCompliance: true });
  t.after(() => harness.close());
  const server = await harness.serverFor(t);
  const workerLogin = await harness.login(server, '09120000191', 'WORKER');
  const workerId = workerLogin.user.id;
  const worker = harness.store.getUser(workerId);
  worker.status = 'APPROVED';
  harness.store.updateUser(worker);
  const workerToken = workerLogin.token;

  const unauthAdmin = await harness.request(server, { pathname: '/api/admin/worker-compliance/settings' });
  assert.equal(unauthAdmin.status, 401);

  const initial = await harness.request(server, { pathname: '/api/workers/me/compliance', token: workerToken });
  assert.equal(initial.status, 200);
  assert.equal(initial.json.compliance.agreementAvailable, false);
  const blockedOrders = await harness.request(server, { pathname: '/api/orders/available', token: workerToken });
  assert.equal(blockedOrders.status, 403);
  assert.equal(blockedOrders.json.code, 'WORKER_AGREEMENT_REQUIRED');
  const blockedAccept = await harness.request(server, { method: 'PUT', pathname: '/api/orders/not-a-real-order/accept', token: workerToken, body: {} });
  assert.equal(blockedAccept.status, 403);
  assert.equal(blockedAccept.json.code, 'WORKER_AGREEMENT_REQUIRED');
  const blockedOffers = await harness.request(server, { pathname: '/api/workers/me/offers', token: workerToken });
  assert.equal(blockedOffers.status, 403);

  const adminToken = await harness.adminLogin(server);
  harness.store.workerCompliance.enrollWorker(workerId, 'admin');
  const adminSettings = await harness.request(server, { pathname: '/api/admin/worker-compliance/settings', token: adminToken });
  assert.equal(adminSettings.status, 200);
  assert.equal(adminSettings.json.data.settings.configured, false);
  const savedSettings = await harness.request(server, {
    method: 'PUT', pathname: '/api/admin/worker-compliance/settings', token: adminToken,
    body: { expectedVersion: 0, guaranteeAmount: 250000, currencyUnit: '\u062a\u0648\u0645\u0627\u0646', ownerApproved: true, ownerApprovalNote: 'Owner approved guarantee amount.' },
  });
  assert.equal(savedSettings.status, 200);

  const agreementAdmin = await harness.request(server, { pathname: '/api/admin/worker-compliance/agreements', token: adminToken });
  assert.equal(agreementAdmin.status, 200);
  assert.match(agreementAdmin.json.data.draft.content, /پیش‌نویس اولیه/);
  const draft = await harness.request(server, {
    method: 'PUT', pathname: '/api/admin/worker-compliance/agreements/draft', token: adminToken,
    body: { expectedRevision: 1, content: completeAgreement(agreementAdmin.json.data.draft.content) + '\\n\\nبند تکمیلی آزمون.' },
  });
  assert.equal(draft.status, 200);
  const published = await harness.request(server, {
    method: 'POST', pathname: '/api/admin/worker-compliance/agreements/draft/publish', token: adminToken,
    body: { expectedRevision: 2, legalReviewed: true, ownerApproved: true, approvalNote: 'Legal review and owner approval recorded.' },
  });
  assert.equal(published.status, 200);
  assert.match(published.json.current.content, /250,000 تومان/);

  const current = await harness.request(server, { pathname: '/api/workers/me/compliance', token: workerToken });
  assert.equal(current.json.compliance.agreementAvailable, true);
  assert.equal(current.json.compliance.agreementAccepted, false);
  const image = { mimeType: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64') };
  const beforeAcceptance = await harness.request(server, {
    method: 'POST', pathname: '/api/workers/me/guarantees/paper', token: workerToken,
    body: { document: image, deliveryMethod: 'POST' },
  });
  assert.equal(beforeAcceptance.status, 409);
  assert.equal(beforeAcceptance.json.code, 'agreement-required');

  const accepted = await harness.request(server, {
    method: 'POST', pathname: '/api/workers/me/agreement-acceptance', token: workerToken,
    body: { version: published.json.current.version, contentHash: published.json.current.contentHash, accepted: true },
  });
  assert.equal(accepted.status, 200);
  const submitted = await harness.request(server, {
    method: 'POST', pathname: '/api/workers/me/guarantees/paper', token: workerToken,
    body: { document: image, deliveryMethod: 'POST' },
  });
  assert.equal(submitted.status, 201);
  assert.equal(submitted.json.guarantee.status, 'PENDING_REVIEW');
  assert.equal(submitted.json.compliance.eligible, false);

  const adminItems = await harness.request(server, { pathname: '/api/admin/worker-compliance', token: adminToken });
  assert.equal(adminItems.status, 200);
  const item = adminItems.json.items.find(entry => entry.workerId === workerId);
  assert.ok(item);
  assert.equal(item.hasDocument, true);
  const document = await harness.request(server, {
    pathname: '/api/admin/workers/' + workerId + '/guarantees/' + item.id + '/document', token: adminToken,
  });
  assert.equal(document.status, 200);

  const preliminary = await harness.request(server, {
    method: 'PUT', pathname: '/api/admin/workers/' + workerId + '/guarantees/' + item.id + '/decision',
    token: adminToken, body: { decision: 'PRELIMINARY_APPROVED' },
  });
  assert.equal(preliminary.status, 200);
  assert.equal(preliminary.json.guarantee.status, 'PRELIMINARY_APPROVED');
  assert.equal(preliminary.json.compliance.eligible, false);

  const tracking = await harness.request(server, {
    method: 'PUT', pathname: '/api/workers/me/guarantees/tracking', token: workerToken,
    body: { trackingCode: '1234567890123', expectedUpdatedAt: preliminary.json.guarantee.updatedAt },
  });
  assert.equal(tracking.status, 200);
  assert.equal(tracking.json.guarantee.status, 'IN_TRANSIT');

  const received = await harness.request(server, {
    method: 'PUT', pathname: '/api/admin/workers/' + workerId + '/guarantees/' + item.id + '/decision',
    token: adminToken, body: { decision: 'ORIGINAL_RECEIVED', note: 'اصل سفته در این آزمون دریافت شد.' },
  });
  assert.equal(received.status, 200);
  assert.equal(received.json.guarantee.status, 'ORIGINAL_RECEIVED');
  assert.match(received.json.guarantee.receiptNumber, /^PKS-/);
  const finalApproval = await harness.request(server, { method: 'PUT', pathname: '/api/admin/workers/' + workerId + '/guarantees/' + item.id + '/decision', token: adminToken, body: { decision: 'APPROVED', note: 'Final paper guarantee approved.' } });
  assert.equal(finalApproval.status, 200);
  assert.equal(finalApproval.json.compliance.eligible, true);
  const nowAvailable = await harness.request(server, { pathname: '/api/orders/available', token: workerToken });
  assert.equal(nowAvailable.status, 200);

  const agreementState = await harness.request(server, { pathname: '/api/admin/worker-compliance/agreements', token: adminToken });
  const nextDraft = await harness.request(server, {
    method: 'PUT', pathname: '/api/admin/worker-compliance/agreements/draft', token: adminToken,
    body: { expectedRevision: 0, content: completeAgreement(agreementState.json.data.templateForNext) + '\\n\\nنسخه جدید آزمون.' },
  });
  assert.equal(nextDraft.status, 200);
  const nextPublished = await harness.request(server, {
    method: 'POST', pathname: '/api/admin/worker-compliance/agreements/draft/publish', token: adminToken,
    body: { expectedRevision: 1, legalReviewed: true, ownerApproved: true, approvalNote: 'Legal review and owner approval recorded.' },
  });
  assert.equal(nextPublished.status, 200);
  const archivedAgreement = await harness.request(server, { pathname: '/api/admin/worker-compliance/agreements/' + published.json.current.version, token: adminToken });
  assert.equal(archivedAgreement.status, 200);
  assert.equal(archivedAgreement.json.agreement.status, 'ARCHIVED');
  assert.match(archivedAgreement.json.agreement.content, /250,000 تومان/);
  const reacceptRequired = await harness.request(server, { pathname: '/api/orders/available', token: workerToken });
  assert.equal(reacceptRequired.status, 403);
  assert.equal(reacceptRequired.json.code, 'WORKER_AGREEMENT_REQUIRED');
  const acceptedAgain = await harness.request(server, {
    method: 'POST', pathname: '/api/workers/me/agreement-acceptance', token: workerToken,
    body: { version: nextPublished.json.current.version, contentHash: nextPublished.json.current.contentHash, accepted: true },
  });
  assert.equal(acceptedAgain.status, 200);
  const availableAgain = await harness.request(server, { pathname: '/api/orders/available', token: workerToken });
  assert.equal(availableAgain.status, 200);

  const electronicLogin = await harness.login(server, '09120000192', 'WORKER');
  const electronicWorker = harness.store.getUser(electronicLogin.user.id);
  harness.store.workerCompliance.enrollWorker(electronicWorker.id, 'admin');
  electronicWorker.status = 'APPROVED';
  harness.store.updateUser(electronicWorker);
  const electronicAccepted = await harness.request(server, { method: 'POST', pathname: '/api/workers/me/agreement-acceptance', token: electronicLogin.token,
    body: { version: nextPublished.json.current.version, contentHash: nextPublished.json.current.contentHash, accepted: true } });
  assert.equal(electronicAccepted.status, 200);
  const electronicSubmitted = await harness.request(server, { method: 'POST', pathname: '/api/workers/me/guarantees/electronic', token: electronicLogin.token,
    body: { provider: 'سامانه رسمی صادرکننده', referenceId: 'ESNOTE-12345678' } });
  assert.equal(electronicSubmitted.status, 201);
  assert.equal(electronicSubmitted.json.guarantee.status, 'PENDING_VERIFICATION');
  const electronicGuaranteeId = electronicSubmitted.json.guarantee.id;
  const denied = await harness.request(server, { method: 'PUT', pathname: '/api/admin/workers/' + electronicWorker.id + '/guarantees/' + electronicGuaranteeId + '/decision',
    token: adminToken, body: { decision: 'VERIFIED', verifiedOnOfficialPlatform: false, verificationReference: 'REF-12345', note: 'بررسی شد.' } });
  assert.equal(denied.status, 409);
  const verified = await harness.request(server, { method: 'PUT', pathname: '/api/admin/workers/' + electronicWorker.id + '/guarantees/' + electronicGuaranteeId + '/decision',
    token: adminToken, body: { decision: 'VERIFIED', verifiedOnOfficialPlatform: true, verificationReference: 'REF-12345', verificationSource: 'official-registry', note: 'در مرجع رسمی مشاهده و تطبیق شد.' } });
  assert.equal(verified.status, 200);
  const electronicFinalApproval = await harness.request(server, { method: 'PUT', pathname: '/api/admin/workers/' + electronicWorker.id + '/guarantees/' + electronicGuaranteeId + '/decision', token: adminToken, body: { decision: 'APPROVED', note: 'Final electronic guarantee approved.' } });
  assert.equal(electronicFinalApproval.status, 200);
  assert.equal(electronicFinalApproval.json.compliance.eligible, true);
});
