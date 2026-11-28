import { memoryStore } from '../store/memory-store.mjs';

export class OperationsService {
  constructor(store = memoryStore) {
    this.store = store;
  }

  queues() {
    const payments = this.store.listPayments();
    return [
      { label: 'Pending approval', count: payments.filter(payment => payment.status === 'Approval required').length, tone: 'blue', href: 'approvals' },
      { label: 'Screening review', count: payments.filter(payment => payment.status === 'Screening review').length, tone: 'amber', href: 'compliance' },
      { label: 'Delayed payments', count: payments.filter(payment => payment.status === 'Network pending').length, tone: 'rose', href: 'payments' },
      { label: 'Reconciliation items', count: payments.filter(payment => payment.status === 'Reconciliation').length, tone: 'violet', href: 'reconciliation' },
    ];
  }

  approvalQueue() {
    return this.store.listPayments().filter(payment => payment.status === 'Approval required' && payment.approvalStatus === 'pending');
  }

  screeningQueue() {
    return this.store.listPayments().filter(payment => payment.status === 'Screening review' && payment.screeningStatus === 'review');
  }
}
