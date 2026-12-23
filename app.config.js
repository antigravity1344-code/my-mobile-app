const customer = require('./app.customer.json');
const worker = require('./app.worker.json');

const variants = { customer, worker };
const variant = process.env.PAKSHO_APP_VARIANT || 'customer';

if (!Object.hasOwn(variants, variant)) {
  throw new Error('PAKSHO_APP_VARIANT must be customer or worker.');
}

if (process.env.EXPO_PUBLIC_PAKSHO_ISOLATED_TEST === '1') {
  if (process.env.EXPO_PUBLIC_APP_FLAVOR !== variant ||
      process.env.EXPO_PUBLIC_API_URL !== 'http://127.0.0.1:4000/api') {
    throw new Error('Isolated OTA requires explicit matching role and local test API.');
  }
}

module.exports = () => variants[variant];
