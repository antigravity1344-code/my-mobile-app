const customer = require('./app.customer.json');
const worker = require('./app.worker.json');

const variants = { customer, worker };
const variant = process.env.PAKSHO_APP_VARIANT || 'customer';

if (!Object.hasOwn(variants, variant)) {
  throw new Error('PAKSHO_APP_VARIANT must be customer or worker.');
}

if (process.env.EXPO_PUBLIC_PAKSHO_ISOLATED_TEST === '1') {
  const isolatedTestApis = new Set([
    'http://127.0.0.1:4000/api',
    'https://staging.pakshu.ir/api',
  ]);
  if (process.env.EXPO_PUBLIC_APP_FLAVOR !== variant ||
      !isolatedTestApis.has(process.env.EXPO_PUBLIC_API_URL)) {
    throw new Error('Isolated test requires explicit matching role and an approved isolated or staging test API.');
  }
}

module.exports = () => variants[variant];
