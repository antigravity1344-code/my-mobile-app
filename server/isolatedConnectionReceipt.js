'use strict';

const MAX_AGE_MS = 120000;
const NONCE = /^(\d{13})\.[a-f0-9]{32}$/;
const LOOPBACK = new Set(['127.0.0.1', '::ffff:127.0.0.1']);

function createIsolatedConnectionReceipt({ env, requireUser, commit, pid = process.pid, now = Date.now }) {
  const used = new Map();
  return (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (env.PAKSHO_ISOLATED_CONNECTION_RECEIPT !== '1' || env.NODE_ENV !== 'development' ||
        env.PAKSHO_SMS_MODE !== 'fake' || env.PAKSHO_BIND_HOST !== '127.0.0.1' ||
        env.PORT !== '4005' || req.socket.localPort !== 4005 || !LOOPBACK.has(req.socket.remoteAddress)) {
      return res.status(404).json({ success: false });
    }

    const user = requireUser(req, res);
    if (!user) return;
    if (!['CUSTOMER', 'WORKER'].includes(user.role)) return res.status(403).json({ success: false });

    const nonce = req.get('x-paksho-qa-challenge');
    const issued = Number(typeof nonce === 'string' ? NONCE.exec(nonce)?.[1] : NaN);
    const time = now();
    if (!Number.isFinite(issued) || issued > time || time - issued >= MAX_AGE_MS) {
      return res.status(400).json({ success: false });
    }

    for (const [challenge, expires] of used) {
      if (expires <= time) used.delete(challenge);
    }
    if (used.has(nonce)) return res.status(409).json({ success: false });
    if (used.size >= 4096) return res.status(503).json({ success: false });
    used.set(nonce, issued + MAX_AGE_MS);
    return res.json({ success: true, receipt: { nonce, role: user.role, pid, commit } });
  };
}

module.exports = { createIsolatedConnectionReceipt };
