import { createHash } from 'node:crypto';
import { CORRIDORS } from '../contracts.mjs';
import { ApiError } from '../http/api-error.mjs';

const CURRENCY_SCALE = Object.freeze({ IDR: 0, EUR: 2, SGD: 2 });
const RATE_SCALE = 100_000_000n;
const CORRIDOR_RULES = Object.freeze({
  'ID → EU': { source: 'IDR', target: 'EUR', rate: '0.00005825', min: '1000000', max: '50000000000', minimumFee: '25000', feeBps: 15, route: 'Correspondent + SEPA' },
  'EU → ID': { source: 'EUR', target: 'IDR', rate: '17125.75000000', min: '1', max: '2000000', minimumFee: '8', feeBps: 15, route: 'Correspondent banking' },
  'ID → SG': { source: 'IDR', target: 'SGD', rate: '0.00008815', min: '1000000', max: '50000000000', minimumFee: '25000', feeBps: 15, route: 'Singapore local rail' },
  'SG → ID': { source: 'SGD', target: 'IDR', rate: '11350.25000000', min: '10', max: '5000000', minimumFee: '12', feeBps: 15, route: 'Singapore local rail' },
});

function toMinorUnits(value, currency, field = 'amount') {
  const scale = CURRENCY_SCALE[currency];
  const pattern = scale === 0 ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${scale}})?$`);
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw ApiError.badRequest(`${field} must be a positive ${currency} amount with at most ${scale} decimal places.`, { field, currency, scale });
  }
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
}

function fromMinorUnits(value, currency) {
  const scale = CURRENCY_SCALE[currency];
  const divisor = 10n ** BigInt(scale);
  const whole = value / divisor;
  if (!scale) return whole.toString();
  const fraction = (value % divisor).toString().padStart(scale, '0');
  return `${whole}.${fraction}`;
}

function rateToInteger(rate) {
  const [whole, fraction = ''] = rate.split('.');
  return BigInt(whole) * RATE_SCALE + BigInt((fraction + '00000000').slice(0, 8));
}

function roundHalfUp(numerator, denominator) {
  return (numerator + denominator / 2n) / denominator;
}

function assertDate(value, field) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw ApiError.badRequest(`${field} must use YYYY-MM-DD format.`, { field });
  }
  const timestamp = new Date(`${value}T00:00:00.000Z`).getTime();
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw ApiError.badRequest(`${field} must be a valid calendar date.`, { field });
  }
}

export function getCorridorRule(corridor) {
  if (!CORRIDORS.includes(corridor)) {
    throw ApiError.badRequest('The requested payment corridor is not supported.', { field: 'corridor', allowedValues: CORRIDORS });
  }
  return CORRIDOR_RULES[corridor];
}

export function createIndicativeQuote(corridor, amount, now = new Date()) {
  const rule = getCorridorRule(corridor);
  const sourceMinor = toMinorUnits(amount, rule.source);
  const minimum = toMinorUnits(rule.min, rule.source);
  const maximum = toMinorUnits(rule.max, rule.source);
  if (sourceMinor < minimum || sourceMinor > maximum) {
    throw ApiError.badRequest(`Amount must be between ${rule.min} and ${rule.max} ${rule.source} for this corridor.`, { field: 'amount', min: rule.min, max: rule.max, currency: rule.source });
  }

  const rateInteger = rateToInteger(rule.rate);
  const targetScale = 10n ** BigInt(CURRENCY_SCALE[rule.target]);
  const sourceScale = 10n ** BigInt(CURRENCY_SCALE[rule.source]);
  const beneficiaryMinor = roundHalfUp(sourceMinor * rateInteger * targetScale, RATE_SCALE * sourceScale);
  const proportionalFee = (sourceMinor * BigInt(rule.feeBps) + 9_999n) / 10_000n;
  const minimumFee = toMinorUnits(rule.minimumFee, rule.source);
  const feeMinor = proportionalFee > minimumFee ? proportionalFee : minimumFee;
  const validUntil = new Date(now.getTime() + 5 * 60_000);
  const normalizedAmount = fromMinorUnits(sourceMinor, rule.source);
  const digest = createHash('sha256').update(`${corridor}|${normalizedAmount}|${rule.rate}`).digest('hex').slice(0, 12).toUpperCase();

  return {
    quoteId: `FX-${digest}`,
    sourceAmount: normalizedAmount,
    sourceCurrency: rule.source,
    feeAmount: fromMinorUnits(feeMinor, rule.source),
    totalDebit: fromMinorUnits(sourceMinor + feeMinor, rule.source),
    targetAmount: fromMinorUnits(beneficiaryMinor, rule.target),
    targetCurrency: rule.target,
    rate: rule.rate,
    rateSource: 'CrossFlow simulated indicative rate',
    spreadBps: 45,
    feeBps: rule.feeBps,
    route: rule.route,
    issuedAt: now.toISOString(),
    validUntil: validUntil.toISOString(),
    simulated: true,
  };
}

function requiredString(data, field, label, maxLength = 120) {
  const value = typeof data[field] === 'string' ? data[field].trim() : '';
  if (!value) throw ApiError.badRequest(`${label} is required.`, { field });
  if (value.length > maxLength) throw ApiError.badRequest(`${label} must be ${maxLength} characters or fewer.`, { field, maxLength });
  return value;
}

function maskIdentifier(value) {
  const normalized = value.replace(/\s+/g, '');
  return `•••• ${normalized.slice(-4)}`;
}

export function validateAndNormalizeInstruction(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw ApiError.badRequest('A payment instruction object is required.');
  const corridor = requiredString(data, 'corridor', 'Corridor', 20);
  const rule = getCorridorRule(corridor);
  const debtor = requiredString(data, 'debtor', 'Debtor name');
  const creditor = requiredString(data, 'creditor', 'Creditor name');
  const debtorAccount = requiredString(data, 'debtorAccount', 'Debtor account', 34);
  const creditorAccount = requiredString(data, 'creditorAccount', 'Creditor account', 34);
  const debtorInstitution = requiredString(data, 'debtorInstitution', 'Debtor institution', 120);
  const creditorInstitution = requiredString(data, 'creditorInstitution', 'Creditor institution', 120);
  if (!/^[A-Za-z0-9 ._/-]{6,34}$/.test(debtorAccount) || !/^[A-Za-z0-9 ._/-]{6,34}$/.test(creditorAccount)) {
    throw ApiError.badRequest('Account references must be 6–34 characters and contain only letters, digits, spaces, or ._/- characters.', { fields: ['debtorAccount', 'creditorAccount'] });
  }
  const amount = requiredString(data, 'amount', 'Amount', 32);
  const quote = createIndicativeQuote(corridor, amount);
  const purpose = requiredString(data, 'purpose', 'Purpose code', 4).toUpperCase();
  if (!['GDDS', 'SUPP', 'SALA', 'INTC', 'OTHR'].includes(purpose)) {
    throw ApiError.badRequest('Purpose code is not supported by the local corridor profile.', { field: 'purpose', allowedValues: ['GDDS', 'SUPP', 'SALA', 'INTC', 'OTHR'] });
  }
  const requestedExecutionDate = requiredString(data, 'requestedExecutionDate', 'Requested execution date', 10);
  assertDate(requestedExecutionDate, 'requestedExecutionDate');
  if (requestedExecutionDate < new Date().toISOString().slice(0, 10)) {
    throw ApiError.badRequest('Requested execution date cannot be in the past.', { field: 'requestedExecutionDate' });
  }
  const remittance = typeof data.remittance === 'string' ? data.remittance.trim() : '';
  if (remittance.length > 140) throw ApiError.badRequest('Remittance information must be 140 characters or fewer.', { field: 'remittance', maxLength: 140 });

  return {
    debtor, creditor, debtorAccount: maskIdentifier(debtorAccount), creditorAccount: maskIdentifier(creditorAccount),
    debtorInstitution, creditorInstitution, corridor, source: rule.source, target: rule.target,
    amount: quote.sourceAmount, status: 'Draft', risk: 'Low', route: 'Not evaluated', scenario: 'payment-initiation',
    requestedExecutionDate, purpose, remittance, quote,
  };
}
