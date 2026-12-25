'use strict';

const { rateToBasisPoints, cloneRules, parseRules } = require('./commissionPolicy');

function createOrderCommissionLock({ database, transaction, commissionPolicy }) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS order_commission_locks (
      orderId TEXT NOT NULL,
      acceptanceNo INTEGER NOT NULL CHECK (acceptanceNo > 0),
      workerId TEXT NOT NULL,
      policyVersion INTEGER NOT NULL CHECK (policyVersion >= 0),
      rateBps INTEGER NOT NULL CHECK (rateBps BETWEEN 0 AND 10000),
      rulesJson TEXT NOT NULL,
      lockedAt TEXT NOT NULL,
      PRIMARY KEY (orderId, acceptanceNo)
    );
    CREATE TRIGGER IF NOT EXISTS order_commission_locks_no_update
    BEFORE UPDATE ON order_commission_locks
    BEGIN SELECT RAISE(ABORT, 'order commission lock is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS order_commission_locks_no_delete
    BEFORE DELETE ON order_commission_locks
    BEGIN SELECT RAISE(ABORT, 'order commission lock is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS order_commission_locks_no_replace
    BEFORE INSERT ON order_commission_locks
    WHEN EXISTS (
      SELECT 1 FROM order_commission_locks
      WHERE orderId = NEW.orderId AND acceptanceNo = NEW.acceptanceNo
    )
    BEGIN SELECT RAISE(ABORT, 'order commission lock is immutable'); END;
  `);
  const insert = database.prepare(`INSERT INTO order_commission_locks
    (orderId, acceptanceNo, workerId, policyVersion, rateBps, rulesJson, lockedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const current = database.prepare(`SELECT * FROM order_commission_locks
    WHERE orderId = ? AND workerId = ? ORDER BY acceptanceNo DESC LIMIT 1`);
  function decode(row) {
    if (!row) return null;
    const rules = parseRules(JSON.parse(row.rulesJson));
    if (!rules) throw new Error('INVALID_COMMISSION_LOCK');
    return {
      orderId: row.orderId,
      acceptanceNo: row.acceptanceNo,
      workerId: row.workerId,
      policyVersion: row.policyVersion,
      rateBps: row.rateBps,
      rules,
      lockedAt: row.lockedAt,
    };
  }
  function lock(order, acceptanceNo) {
    return transaction(() => {
      if (!order || typeof order.id !== 'string' || typeof order.cleanerId !== 'string') {
        throw new Error('INVALID_COMMISSION_LOCK');
      }
      if (!Number.isSafeInteger(acceptanceNo) || acceptanceNo < 1) throw new Error('INVALID_COMMISSION_LOCK');
      const policy = commissionPolicy.read();
      const rateBps = rateToBasisPoints(policy.ratePercent);
      const rules = parseRules(policy.rules);
      if (rateBps === null || !rules) throw new Error('INVALID_COMMISSION_POLICY');
      insert.run(order.id, acceptanceNo, order.cleanerId, policy.version, rateBps, JSON.stringify(cloneRules(rules)), new Date().toISOString());
      return decode(current.get(order.id, order.cleanerId));
    });
  }
  function readCurrent(order) {
    if (!order || typeof order.id !== 'string' || typeof order.cleanerId !== 'string') return null;
    return decode(current.get(order.id, order.cleanerId));
  }
  return { lock, readCurrent };
}

module.exports = { createOrderCommissionLock };
