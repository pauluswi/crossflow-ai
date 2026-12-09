import { memoryStore } from '../store/memory-store.mjs';

const MODEL_VERSION = 'synthetic-anomaly-rules-v1.0.0';
const FEATURE_SCHEMA_VERSION = 'payment-risk-features-v1';
const amountThresholdMinor = Object.freeze({ IDR: 1_000_000_000n, EUR: 2_500_000n, SGD: 5_000_000n });
const currencyPrecision = Object.freeze({ IDR: 0, EUR: 2, SGD: 2 });

function toMinorUnits(amount, currency) {
  if (typeof amount !== 'string' || !Object.hasOwn(currencyPrecision, currency) || !/^\d+(?:\.\d+)?$/.test(amount)) return null;
  const [whole, fraction = ''] = amount.split('.');
  const scale = currencyPrecision[currency];
  if (fraction.length > scale) return null;
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
}

export class SyntheticAnomalyScorer {
  constructor(store = memoryStore) { this.store = store; }

  assessAll() {
    const payments = this.store.listPayments();
    const now = new Date().toISOString();
    return payments.map(payment => {
      const amountMinor = toMinorUnits(payment.amount, payment.source);
      const paymentTime = Date.parse(payment.createdAt);
      const related = payments.filter(candidate => candidate.debtor === payment.debtor
        && Number.isFinite(paymentTime)
        && Number.isFinite(Date.parse(candidate.createdAt))
        && Date.parse(candidate.createdAt) <= paymentTime
        && paymentTime - Date.parse(candidate.createdAt) <= 24 * 60 * 60 * 1000);
      const signals = [];
      if (amountMinor !== null && amountThresholdMinor[payment.source] && amountMinor >= amountThresholdMinor[payment.source]) {
        signals.push({ code: 'HIGH_VALUE', label: 'Amount exceeds the synthetic review threshold', contribution: 35, observed: payment.amount, currency: payment.source });
      }
      if (related.length >= 3) {
        signals.push({ code: 'SENDER_BURST', label: 'Three or more sender payments in a rolling 24-hour window', contribution: 30, observedCount: related.length, paymentReferences: related.map(item => item.id) });
      }
      if (payment.screeningStatus === 'review' || payment.status === 'Screening review') {
        signals.push({ code: 'SCREENING_REVIEW', label: 'Payment is awaiting a human screening review', contribution: 35, observed: payment.screeningStatus || payment.status });
      }
      const score = Math.min(100, signals.reduce((total, signal) => total + signal.contribution, 0));
      const assessment = {
        assessmentId: `RISK-${MODEL_VERSION}-${payment.id}`,
        paymentId: payment.id,
        modelVersion: MODEL_VERSION,
        featureSchemaVersion: FEATURE_SCHEMA_VERSION,
        assessedAt: now,
        score,
        band: score >= 60 ? 'high' : score >= 30 ? 'elevated' : 'low',
        confidence: Number((0.7 + score / 300).toFixed(2)),
        signals,
        inputReferences: [...new Set([payment.id, ...signals.flatMap(signal => signal.paymentReferences || [])])],
        rationale: signals.length ? 'Score is the capped sum of deterministic synthetic rule contributions.' : 'No configured synthetic anomaly rule matched this payment snapshot.',
        advisoryOnly: true,
      };
      return this.store.upsertRiskAssessment(assessment);
    });
  }

  list() { return this.assessAll(); }
}
