const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {
  createWorkerDocumentStorage,
  assignDocument,
  restoreDocument,
  rememberDocument,
} = require('./workerDocumentStorage');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-worker-docs-'));
process.env.PAKSHO_DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.PAKSHO_SQLITE_PATH = path.join(tmp, 'paksho.sqlite');
process.env.PAKSHO_WORKER_DOC_DIR = path.join(tmp, 'docs');
process.env.PAKSHO_ADMIN_PASSWORD = 'paksho-test-admin';
process.env.NODE_ENV = 'test';

const { installTestSmsCapture } = require('./testAuthHarness');
const smsCapture = installTestSmsCapture();
const { app, store } = require('./index.js');
require('node:test').after(() => smsCapture.restore());

const PHONE = '09120000099';
const CUSTOMER_PHONE = '09120000098';
const NATIONAL_ID = '0012345678';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

function request(server, { method = 'GET', pathname, token, body }) {
  const payload = body === undefined ? null : JSON.stringify(body);
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: pathname,
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const type = String(res.headers['content-type'] || '');
          let json = null;
          if (type.includes('application/json')) json = JSON.parse(buf.toString('utf8'));
          resolve({ status: res.statusCode, json, buf, type, headers: res.headers });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function workerRecord() {
  return store.getUserByPhone(PHONE, 'WORKER');
}

function onboardingBody(data, mimeType) {
  return {
    name: 'متخصص آزمایشی',
    nationalId: NATIONAL_ID,
    birthDate: '1370/01/01',
    address: 'تهران',
    city: 'تهران',
    bankSheba: 'IR120000000000000000000000',
    idDocFile: { mimeType, data },
  };
}

let server;
let workerToken;
let customerToken;
let adminToken;
let workerId;

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await request(server, { method: 'POST', pathname: '/api/auth/send-otp', body: { phone: PHONE } });
  const code = smsCapture.codeFor(PHONE);
  const verified = await request(server, {
    method: 'POST',
    pathname: '/api/auth/verify-otp',
    body: { phone: PHONE, code, role: 'WORKER' },
  });
  workerToken = verified.json.token;
  workerId = verified.json.user.id;
  await request(server, { method: 'POST', pathname: '/api/auth/send-otp', body: { phone: CUSTOMER_PHONE } });
  const customerCode = smsCapture.codeFor(CUSTOMER_PHONE);
  const customerVerified = await request(server, {
    method: 'POST',
    pathname: '/api/auth/verify-otp',
    body: { phone: CUSTOMER_PHONE, code: customerCode, role: 'CUSTOMER' },
  });
  customerToken = customerVerified.json.token;
  const admin = await request(server, {
    method: 'POST',
    pathname: '/api/admin/login',
    body: { password: process.env.PAKSHO_ADMIN_PASSWORD },
  });
  adminToken = admin.json.token;
});

after(() => {
  server.close();
  store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('worker identity documents stay private', async (t) => {
  await t.test('missing document returns a controlled response', async () => {
    const missing = await request(server, {
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: adminToken,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.json.success, false);
    assert.match(missing.json.message, /مدرک/);
    assert.equal(JSON.stringify(missing.json).includes(tmp), false);
  });

  await t.test('invalid file is rejected', async () => {
    const invalid = await request(server, {
      method: 'PUT',
      pathname: '/api/users/worker-onboarding',
      token: workerToken,
      body: onboardingBody(Buffer.from('not-an-image').toString('base64'), 'image/jpeg'),
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.success, false);
    assert.equal(workerRecord().idDoc, '');
  });

  await t.test('oversized file is rejected', async () => {
    const big = Buffer.alloc(8 * 1024 * 1024 + 1, 0x11);
    big[0] = 0xff;
    big[1] = 0xd8;
    big[2] = 0xff;
    const oversized = await request(server, {
      method: 'PUT',
      pathname: '/api/users/worker-onboarding',
      token: workerToken,
      body: onboardingBody(big.toString('base64'), 'image/jpeg'),
    });
    assert.equal(oversized.status, 400);
    assert.match(oversized.json.message, /۸ مگابایت/);
    assert.match(oversized.json.message, /کوچک‌تری/);
    assert.equal(workerRecord().idDoc, '');
  });

  await t.test('valid upload stores only an opaque id', async () => {
    const uploaded = await request(server, {
      method: 'PUT',
      pathname: '/api/users/worker-onboarding',
      token: workerToken,
      body: onboardingBody(jpeg.toString('base64'), 'image/jpeg'),
    });
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.json.user.status, 'PENDING_VERIFICATION');
    assert.equal(Object.hasOwn(uploaded.json.user, 'idDoc'), false);
    assert.equal(Object.hasOwn(uploaded.json.user, 'idDocPath'), false);
    assert.equal(JSON.stringify(uploaded.json).includes('uploads'), false);
    const saved = workerRecord();
    assert.match(saved.idDoc, /^wd_[0-9a-f]{32}$/);
    assert.equal(Object.hasOwn(saved, 'idDocPath'), false);
    const names = fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR);
    assert.deepEqual(names, [saved.idDoc + '.jpg']);
    assert.equal(names[0].includes(PHONE), false);
    assert.equal(names[0].includes(NATIONAL_ID), false);
  });

  await t.test('public and static routes do not return the file', async () => {
    const documentId = workerRecord().idDoc;
    const me = await request(server, { pathname: '/api/users/me', token: workerToken });
    assert.equal(JSON.stringify(me.json).includes(documentId), false);
    const listed = await request(server, {
      pathname: '/api/admin/users?role=WORKER',
      token: adminToken,
    });
    assert.equal(JSON.stringify(listed.json).includes(documentId), false);
    assert.equal(listed.json.users.some((user) => user.id === workerId && user.hasIdDoc === true), true);
    const exposed = await request(server, {
      pathname: '/uploads/worker-docs/' + documentId + '.jpg',
    });
    assert.equal(exposed.status, 404);
    assert.equal(exposed.buf.includes(jpeg), false);
    assert.equal(exposed.buf.toString('utf8').includes(tmp), false);
  });

  await t.test('worker token cannot read the document', async () => {
    const denied = await request(server, {
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: workerToken,
    });
    assert.equal(denied.status, 401);
    const anonymous = await request(server, {
      pathname: '/api/admin/workers/' + workerId + '/document',
    });
    assert.equal(anonymous.status, 401);
  });

  await t.test('admin can read the document', async () => {
    const readable = await request(server, {
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: adminToken,
    });
    assert.equal(readable.status, 200);
    assert.match(readable.type, /image\/jpeg/);
    assert.deepEqual(readable.buf, jpeg);
    assert.equal(JSON.stringify(readable.buf).includes(tmp), false);
  });

  await t.test('replacement keeps the new document and removes the old file', async () => {
    const previousId = workerRecord().idDoc;
    const replaced = await request(server, {
      method: 'PUT',
      pathname: '/api/users/worker-onboarding',
      token: workerToken,
      body: onboardingBody(jpeg.toString('base64'), 'image/png'),
    });
    assert.equal(replaced.status, 400);
    assert.equal(workerRecord().idDoc, previousId);
    assert.deepEqual(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR), [previousId + '.jpg']);
    const ok = await request(server, {
      method: 'PUT',
      pathname: '/api/users/worker-onboarding',
      token: workerToken,
      body: onboardingBody(png.toString('base64'), 'image/png'),
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.user.status, 'PENDING_VERIFICATION');
    const saved = workerRecord();
    assert.notEqual(saved.idDoc, previousId);
    assert.equal(Object.hasOwn(saved, 'idDocPath'), false);
    const names = fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR);
    assert.deepEqual(names, [saved.idDoc + '.png']);
    assert.equal(names.includes(previousId + '.jpg'), false);
  });

  await t.test('a failed database write does not replace the saved document', async () => {
    const previousId = workerRecord().idDoc;
    const { DatabaseSync } = require('node:sqlite');
    const side = new DatabaseSync(process.env.PAKSHO_SQLITE_PATH);
    side.exec(
      'CREATE TRIGGER fail_user_update BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT, \'forced\'); END'
    );
    const failed = await request(server, {
      method: 'PUT',
      pathname: '/api/users/worker-onboarding',
      token: workerToken,
      body: onboardingBody(jpeg.toString('base64'), 'image/jpeg'),
    });
    side.exec('DROP TRIGGER fail_user_update');
    side.close();
    assert.equal(failed.status, 500);
    const readable = await request(server, {
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: adminToken,
    });
    assert.deepEqual(readable.buf, png);
    assert.equal(workerRecord().idDoc, previousId);
    assert.deepEqual(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR), [previousId + '.png']);
  });

  await t.test('admin delete removes the document', async () => {
    const denied = await request(server, {
      method: 'DELETE',
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: workerToken,
    });
    assert.equal(denied.status, 401);
    const removed = await request(server, {
      method: 'DELETE',
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: adminToken,
    });
    assert.equal(removed.status, 200);
    assert.equal(removed.json.success, true);
    assert.equal(workerRecord().idDoc, '');
    assert.equal(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR).length, 0);
    const missing = await request(server, {
      pathname: '/api/admin/workers/' + workerId + '/document',
      token: adminToken,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.buf.toString('utf8').includes(tmp), false);
  });

  await t.test('three separate documents are private and all require review before activation', async () => {
    const kinds = ['nationalId', 'birthCertificate', 'criminalRecord'];
    const images = {
      nationalId: { mimeType: 'image/jpeg', data: jpeg.toString('base64') },
      birthCertificate: { mimeType: 'image/png', data: png.toString('base64') },
      criminalRecord: { mimeType: 'image/jpeg', data: Buffer.from([255,216,255,1,2,255,217]).toString('base64') },
    };
    const body = { ...onboardingBody(jpeg.toString('base64'), 'image/jpeg'), identityDocuments: images };
    delete body.idDocFile;
    const submit = value => request(server, { method: 'PUT', pathname: '/api/users/worker-onboarding', token: workerToken, body: value });
    const adminRecord = async () => (await request(server, { pathname: '/api/admin/users?role=WORKER', token: adminToken })).json.users.find(u => u.id === workerId);
    const docUrl = kind => '/api/admin/workers/' + workerId + '/documents/' + kind;
    const review = (kind, decision, expectedRevision, token = adminToken) => request(server, {
      method: 'PUT', pathname: docUrl(kind) + '/review', token, body: { review: decision, expectedRevision },
    });
    const approve = () => request(server, { method: 'PUT', pathname: '/api/admin/approve-worker/' + workerId, token: adminToken });
    const activate = () => request(server, { method: 'PUT', pathname: '/api/admin/users/' + workerId + '/status', token: adminToken, body: { status: 'ACTIVE' } });
    assert.equal((await approve()).status, 409);
    assert.equal((await activate()).status, 409);
    assert.equal((await submit({ ...body, identityDocuments: { nationalId: images.nationalId } })).status, 400);
    assert.equal((await submit({ ...body, identityDocuments: { ...images, criminalRecord: { mimeType: 'image/png', data: images.criminalRecord.data } } })).status, 400);
    assert.deepEqual(workerRecord().workerIdentityDocuments, {});
    assert.equal(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR).length, 0);

    const legacyFilename = 'DOC-legacy-worker.jpg';
    const legacyPath = path.join(process.env.PAKSHO_WORKER_DOC_DIR, legacyFilename);
    fs.writeFileSync(legacyPath, jpeg);
    const legacyGetUser = store.getUser;
    store.getUser = id => {
      const user = legacyGetUser.call(store, id);
      return user && user.id === workerId ? { ...user, idDocPath: 'uploads/worker-docs/' + legacyFilename } : user;
    };
    let sent;
    try { sent = await submit(body); }
    finally { store.getUser = legacyGetUser; }
    assert.equal(sent.status, 200);
    assert.equal(fs.existsSync(legacyPath), false);
    assert.equal(Object.hasOwn(workerRecord(), 'idDocPath'), false);
    assert.equal(sent.json.user.status, 'PENDING_VERIFICATION');
    assert.equal(Object.hasOwn(sent.json.user, 'workerIdentityDocuments'), false);
    assert.equal(Object.hasOwn(sent.json.user, 'identityDocuments'), false);
    const first = workerRecord().workerIdentityDocuments;
    assert.equal(new Set(kinds.map(kind => first[kind].documentId)).size, 3);
    assert.equal(workerRecord().idDoc, first.nationalId.documentId);
    const firstAdmin = await adminRecord();
    const ownerSummary = await request(server, { pathname: '/api/workers/me/identity-documents', token: workerToken });
    assert.equal(ownerSummary.status, 200);
    assert.equal(ownerSummary.headers['cache-control'], 'private, no-store');
    for (const kind of kinds) {
      assert.deepEqual(ownerSummary.json.identityDocuments[kind], { present: true, review: 'PENDING' });
    }
    assert.equal(JSON.stringify(ownerSummary.json).includes(first.nationalId.documentId), false);
    assert.equal(JSON.stringify(ownerSummary.json).includes('revision'), false);
    assert.equal((await request(server, { pathname: '/api/workers/me/identity-documents' })).status, 401);
    assert.equal((await request(server, { pathname: '/api/workers/me/identity-documents', token: customerToken })).status, 403);
    for (const kind of kinds) {
      assert.equal(firstAdmin.identityDocuments[kind].review, 'PENDING');
      assert.equal(firstAdmin.identityDocuments[kind].present, true);
      assert.equal(JSON.stringify(firstAdmin).includes(first[kind].documentId), false);
      assert.equal((await request(server, { pathname: docUrl(kind), token: workerToken })).status, 401);
      assert.equal((await request(server, { pathname: docUrl(kind) })).status, 401);
      const file = await request(server, { pathname: docUrl(kind), token: adminToken });
      assert.equal(file.status, 200);
      assert.deepEqual(file.buf, Buffer.from(images[kind].data, 'base64'));
      assert.equal(file.type, images[kind].mimeType);
      assert.equal((await request(server, { pathname: '/uploads/worker-docs/' + first[kind].documentId + '.jpg' })).status, 404);
    }
    assert.equal((await request(server, { pathname: docUrl('unknown'), token: adminToken })).status, 404);
    assert.equal((await review('nationalId', 'APPROVED', firstAdmin.identityDocuments.nationalId.revision, workerToken)).status, 401);
    assert.equal((await review('birthCertificate', 'REJECTED', firstAdmin.identityDocuments.birthCertificate.revision)).status, 200);
    assert.equal(workerRecord().status, 'REJECTED');
    assert.equal((await activate()).status, 409);
    assert.equal((await request(server, { method: 'DELETE', pathname: '/api/admin/workers/' + workerId + '/document', token: adminToken })).status, 409);
    const removed = await request(server, {
      method: 'DELETE', pathname: docUrl('criminalRecord'), token: adminToken,
      body: { expectedRevision: firstAdmin.identityDocuments.criminalRecord.revision },
    });
    assert.equal(removed.status, 200);
    assert.equal((await request(server, { pathname: docUrl('criminalRecord'), token: adminToken })).status, 404);
    assert.equal(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR).length, 2);
    assert.deepEqual(workerRecord().workerIdentityDocuments.nationalId, first.nationalId);

    // Replacing a complete set invalidates prior review revisions and removes old files.
    assert.equal((await submit(body)).status, 200);
    const second = workerRecord().workerIdentityDocuments;
    assert.equal(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR).length, 3);
    for (const kind of kinds) assert.notEqual(first[kind].documentId, second[kind].documentId);
    assert.equal((await review('birthCertificate', 'APPROVED', firstAdmin.identityDocuments.birthCertificate.revision)).status, 409);

    const secondAdmin = await adminRecord();
    assert.equal((await review('nationalId', 'APPROVED', secondAdmin.identityDocuments.nationalId.revision)).status, 200);
    const approvedNationalId = (await adminRecord()).identityDocuments.nationalId;
    const oldBirthPath = path.join(process.env.PAKSHO_WORKER_DOC_DIR, second.birthCertificate.documentId + '.png');
    const partialReplacement = await submit({ ...body, identityDocuments: { birthCertificate: images.birthCertificate } });
    assert.equal(partialReplacement.status, 200);
    const afterPartial = workerRecord().workerIdentityDocuments;
    assert.equal(afterPartial.nationalId.documentId, second.nationalId.documentId);
    assert.equal(afterPartial.nationalId.review, 'APPROVED');
    assert.equal(afterPartial.criminalRecord.documentId, second.criminalRecord.documentId);
    assert.equal(afterPartial.criminalRecord.review, second.criminalRecord.review);
    assert.notEqual(afterPartial.birthCertificate.documentId, second.birthCertificate.documentId);
    assert.equal(afterPartial.birthCertificate.review, 'PENDING');
    assert.equal(workerRecord().idDoc, second.nationalId.documentId);
    assert.equal(fs.existsSync(oldBirthPath), false);
    assert.equal(fs.existsSync(path.join(process.env.PAKSHO_WORKER_DOC_DIR, afterPartial.birthCertificate.documentId + '.png')), true);
    assert.equal(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR).length, 3);
    const afterPartialAdmin = await adminRecord();
    assert.equal(afterPartialAdmin.identityDocuments.nationalId.review, 'APPROVED');
    assert.equal(afterPartialAdmin.identityDocuments.nationalId.revision, approvedNationalId.revision);
    assert.equal(afterPartialAdmin.identityDocuments.birthCertificate.review, 'PENDING');
    const ownerSummaryAfterPartial = await request(server, { pathname: '/api/workers/me/identity-documents', token: workerToken });
    assert.equal(ownerSummaryAfterPartial.json.identityDocuments.nationalId.review, 'APPROVED');
    assert.equal(ownerSummaryAfterPartial.json.identityDocuments.birthCertificate.review, 'PENDING');

    const { DatabaseSync } = require('node:sqlite');
    const side = new DatabaseSync(process.env.PAKSHO_SQLITE_PATH);
    side.exec("CREATE TRIGGER fail_identity_set BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT, 'forced'); END");
    try {
      assert.equal((await submit(body)).status, 500);
    } finally {
      side.exec('DROP TRIGGER fail_identity_set');
      side.close();
    }
    assert.deepEqual(workerRecord().workerIdentityDocuments, afterPartial);
    assert.equal(fs.readdirSync(process.env.PAKSHO_WORKER_DOC_DIR).length, 3);

    const currentAdmin = await adminRecord();
    for (const kind of ['birthCertificate']) {
      assert.equal((await review(kind, 'APPROVED', currentAdmin.identityDocuments[kind].revision)).status, 200);
    }
    assert.equal((await approve()).status, 409);
    assert.equal((await activate()).status, 409);
    assert.equal((await review('criminalRecord', 'APPROVED', currentAdmin.identityDocuments.criminalRecord.revision)).status, 200);
    // All reviews alone are insufficient when a referenced file has been lost.
    const missingPath = path.join(process.env.PAKSHO_WORKER_DOC_DIR, afterPartial.criminalRecord.documentId + '.jpg');
    fs.renameSync(missingPath, missingPath + '.test-held');
    try { assert.equal((await approve()).status, 409); }
    finally { fs.renameSync(missingPath + '.test-held', missingPath); }
    assert.equal((await approve()).status, 200);
    assert.equal(workerRecord().status, 'APPROVED');
    const approvedAdmin = await adminRecord();
    assert.equal((await request(server, {
      method: 'DELETE', pathname: docUrl('criminalRecord'), token: adminToken,
      body: { expectedRevision: approvedAdmin.identityDocuments.criminalRecord.revision },
    })).status, 409);
  });

  await t.test('a partial three-document storage failure removes only newly staged files', () => {
    const { uploadDocuments } = require('./workerIdentityDocuments');
    const storage = createWorkerDocumentStorage(path.join(tmp, 'partial-rollback'));
    const existing = storage.uploadWorkerDocument({ buffer: jpeg, ext: 'jpg' });
    let count = 0;
    const wrapped = {
      ...storage,
      uploadWorkerDocument(file) {
        if (++count === 2) throw Error('forced storage failure');
        return storage.uploadWorkerDocument(file);
      },
    };
    const file = { buffer: jpeg, ext: 'jpg' };
    assert.throws(() => uploadDocuments(wrapped, { birthCertificate: file, criminalRecord: file }, { allowPartial: true }), /forced storage failure/);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'partial-rollback')), [existing.documentId + '.jpg']);
  });

  await t.test('a failed record save restores the previous document', () => {
    const storage = createWorkerDocumentStorage(path.join(tmp, 'rollback'));
    const first = storage.uploadWorkerDocument({ buffer: jpeg, ext: 'jpg' });
    const user = { idDoc: first.documentId, name: 'قبلی' };
    const second = storage.uploadWorkerDocument({ buffer: jpeg, ext: 'jpg' });
    const previous = rememberDocument(user);
    assignDocument(user, second.documentId);
    user.name = 'جدید';
    user.name = 'قبلی';
    restoreDocument(user, previous);
    storage.deleteWorkerDocument(second.documentId);
    assert.equal(user.idDoc, first.documentId);
    assert.equal(storage.getWorkerDocument(second.documentId), null);
    assert.deepEqual(storage.getWorkerDocument(first.documentId).data, jpeg);
  });
});
