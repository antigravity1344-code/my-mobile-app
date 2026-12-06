const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createTestHarness } = require('./testAuthHarness');

const harness = createTestHarness('paksho-compact-otp-');
const { request, store } = harness;
const previous = process.env.PAKSHO_COMPACT_OTP_RESPONSE;
after(() => {
  if (previous === undefined) delete process.env.PAKSHO_COMPACT_OTP_RESPONSE;
  else process.env.PAKSHO_COMPACT_OTP_RESPONSE = previous;
  harness.close();
});

test('opt-in compact OTP keeps both roles and sessions valid without modifying oversized avatars', async (t) => {
  const server = await harness.serverFor(t);
  const avatar = 'data:image/jpeg;base64,' + Buffer.alloc(163840, 65).toString('base64');
  for (const [phone, role] of [['09120006931', 'CUSTOMER'], ['09120006932', 'WORKER']]) {
    process.env.PAKSHO_COMPACT_OTP_RESPONSE = '0';
    const initial = await harness.login(server, phone, role);
    const updated = await request(server, { method: 'PUT', pathname: '/api/users/avatar', token: initial.token, body: { avatar } });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.user.avatar, avatar);
    const normal = await harness.login(server, phone, role);
    assert.equal(normal.user.avatar, avatar);
    assert.ok(Buffer.byteLength(JSON.stringify(normal)) > 200000);
    process.env.PAKSHO_COMPACT_OTP_RESPONSE = '1';
    const compact = await harness.login(server, phone, role);
    assert.equal(compact.success, true);
    assert.equal(compact.user.id, initial.user.id);
    assert.equal(compact.user.phone, phone);
    assert.equal(compact.user.role, role);
    assert.equal(compact.user.status, normal.user.status);
    assert.equal(compact.user.isProfileComplete, normal.user.isProfileComplete);
    assert.equal(compact.user.avatar, '');
    assert.equal(compact.user.avatarDeferred, true);
    assert.ok(Buffer.byteLength(JSON.stringify(compact)) < 2048);
    assert.equal(typeof compact.token, 'string');
    assert.equal(store.getUser(initial.user.id).avatar, avatar);
    const me = await request(server, { pathname: '/api/users/me', token: compact.token });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.avatar, avatar);
    assert.equal(me.json.user.avatarDeferred, undefined);
  }
});

test('new accounts and small avatars retain the existing OTP response contract', async (t) => {
  process.env.PAKSHO_COMPACT_OTP_RESPONSE = '1';
  const server = await harness.serverFor(t);
  const phone = '09120006933';
  const initial = await harness.login(server, phone, 'CUSTOMER');
  assert.equal(initial.user.avatar, '');
  assert.equal(initial.user.avatarDeferred, undefined);
  const small = 'data:image/png;base64,iVBORw0KGgo=';
  const updated = await request(server, { method: 'PUT', pathname: '/api/users/avatar', token: initial.token, body: { avatar: small } });
  assert.equal(updated.status, 200);
  const next = await harness.login(server, phone, 'CUSTOMER');
  assert.equal(next.user.avatar, small);
  assert.equal(next.user.avatarDeferred, undefined);
});
