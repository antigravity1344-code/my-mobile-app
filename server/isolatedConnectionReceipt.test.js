'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createIsolatedConnectionReceipt } = require('./isolatedConnectionReceipt');

const time = 1765974000000;
const commit = 'a'.repeat(40);
const env = { NODE_ENV: 'development', PAKSHO_ISOLATED_CONNECTION_RECEIPT: '1',
  PAKSHO_SMS_MODE: 'fake', PAKSHO_BIND_HOST: '127.0.0.1', PORT: '4005' };
const challenge = (issued = time) => issued + '.' + 'b'.repeat(32);

function fixture(overrides = {}) {
  const calls = [];
  const handler = createIsolatedConnectionReceipt({
    env, commit, pid: 73, now: () => time,
    requireUser(req, res) {
      calls.push('standard auth');
      if (req.user) return req.user;
      res.status(401).json({ success: false });
      return null;
    },
    ...overrides,
  });
  const request = ({ role, nonce = challenge(), remoteAddress = '127.0.0.1', localPort = 4005 } = {}) => {
    const response = { statusCode: 200, headers: {},
      set(key, value) { this.headers[key] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    handler({ socket: { remoteAddress, localPort }, user: role ? { role, id: 'private-test-user' } : null,
      get: name => name === 'x-paksho-qa-challenge' ? nonce : undefined }, response);
    return response;
  };
  return { request, calls };
}

test('only canonical authenticated roles receive fresh, minimal, non-cacheable receipts', () => {
  for (const role of ['CUSTOMER', 'WORKER']) {
    const { request, calls } = fixture();
    assert.equal(request().statusCode, 401);
    const good = request({ role });
    assert.equal(good.statusCode, 200);
    assert.equal(good.headers['Cache-Control'], 'no-store');
    assert.deepEqual(good.body, { success: true, receipt: { nonce: challenge(), role, pid: 73, commit } });
    assert.deepEqual(calls, ['standard auth', 'standard auth']);
    assert.equal(request({ role: 'CUSTOMER' }).statusCode, 409);
  }
  assert.equal(fixture().request({ role: 'ADMIN' }).statusCode, 403);
});

test('rejects expired, future and malformed challenges', () => {
  for (const nonce of [challenge(time - 120000), challenge(time + 1), 'invalid']) {
    assert.equal(fixture().request({ role: 'WORKER', nonce }).statusCode, 400);
  }
});

test('disabled, production, real SMS, remote peer and wrong port fail before authentication', () => {
  for (const changed of [{ PAKSHO_ISOLATED_CONNECTION_RECEIPT: '0' }, { NODE_ENV: 'production' }, { PAKSHO_SMS_MODE: 'real' }]) {
    const { request, calls } = fixture({ env: { ...env, ...changed } });
    assert.equal(request({ role: 'WORKER' }).statusCode, 404);
    assert.deepEqual(calls, []);
  }
  const { request, calls } = fixture();
  assert.equal(request({ role: 'WORKER', remoteAddress: '10.0.0.4' }).statusCode, 404);
  assert.equal(request({ role: 'WORKER', localPort: 4000 }).statusCode, 404);
  assert.deepEqual(calls, []);
});
