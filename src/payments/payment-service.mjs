import { PAYMENT_STATUSES } from '../contracts.mjs';
import { memoryStore } from '../store/memory-store.mjs';

export class PaymentService {
  constructor(store = memoryStore) {
    this.store = store;
  }

  list({ query = '', status = '' } = {}) {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return this.store.listPayments().filter(payment => {
      const searchable = `${payment.id} ${payment.debtor} ${payment.creditor} ${payment.corridor}`.toLocaleLowerCase();
      return (!normalizedQuery || searchable.includes(normalizedQuery)) && (!status || payment.status === status);
    });
  }

  static isKnownStatus(status) {
    return PAYMENT_STATUSES.includes(status);
  }
}
