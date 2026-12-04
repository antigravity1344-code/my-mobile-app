const customer = require('./app.customer.json');
const worker = require('./app.worker.json');

const variants = { customer, worker };
const variant = process.env.PAKSHO_APP_VARIANT || 'customer';

if (!Object.hasOwn(variants, variant)) {
  throw new Error('PAKSHO_APP_VARIANT must be customer or worker.');
}

module.exports = () => variants[variant];
