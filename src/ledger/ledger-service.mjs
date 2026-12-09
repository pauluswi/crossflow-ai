import { memoryStore } from '../store/memory-store.mjs';

const precision = Object.freeze({ IDR: 0, EUR: 2, SGD: 2 });

function toMinorUnits(amount, currency) {
  const scale = precision[currency];
  if (scale === undefined || typeof amount !== 'string' || !/^\d+(?:\.\d+)?$/.test(amount)) {
    throw new TypeError(`Invalid ledger amount or currency: ${amount} ${currency}`);
  }
  const [whole, fraction = ''] = amount.split('.');
  if (fraction.length > scale) throw new TypeError(`Amount exceeds ${currency} precision.`);
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
}

export function assertJournalBalanced(journal) {
  const totals = new Map();
  for (const entry of journal.entries) {
    const amount = toMinorUnits(entry.amount, entry.currency);
    const total = totals.get(entry.currency) || { debit: 0n, credit: 0n };
    total[entry.side] += amount;
    totals.set(entry.currency, total);
  }
  for (const [currency, total] of totals) {
    if (total.debit !== total.credit) throw new TypeError(`Journal is not balanced for ${currency}.`);
  }
  return true;
}

export class LedgerService {
  constructor(store = memoryStore) { this.store = store; }

  postSettlement(payment) {
    if (payment.status !== 'Settled' || !payment.quote?.targetAmount) return null;
    const journal = {
      id: `JRN-${payment.id}`,
      paymentId: payment.id,
      type: 'settlement',
      status: 'posted',
      postedAt: payment.updatedAt,
      entries: [
        { account: 'customer-funds', side: 'debit', amount: payment.amount, currency: payment.source },
        { account: 'source-settlement-clearing', side: 'credit', amount: payment.amount, currency: payment.source },
        { account: 'target-settlement-clearing', side: 'debit', amount: payment.quote.targetAmount, currency: payment.target },
        { account: 'beneficiary-payable', side: 'credit', amount: payment.quote.targetAmount, currency: payment.target },
      ],
    };
    assertJournalBalanced(journal);
    return this.store.createJournal(journal);
  }

  listJournals() { return this.store.listJournals(); }
}
