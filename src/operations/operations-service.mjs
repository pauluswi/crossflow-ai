import { memoryStore } from '../store/memory-store.mjs';
import { ReconciliationService } from './reconciliation-service.mjs';

export class OperationsService {
  constructor(store = memoryStore) {
    this.store = store;
  }

  queues() {
    const payments = this.store.listPayments();
    const outbox = this.store.listOutbox();
    const openExceptions = new ReconciliationService(this.store).listExceptions().filter(exception => exception.status === 'open');
    return [
      { label: 'Pending approval', count: payments.filter(payment => payment.status === 'Approval required').length, tone: 'blue', href: 'approvals' },
      { label: 'Screening review', count: payments.filter(payment => payment.status === 'Screening review').length, tone: 'amber', href: 'compliance' },
      { label: 'Delayed payments', count: payments.filter(payment => payment.status === 'Network pending').length, tone: 'rose', href: 'payments' },
      { label: 'Reconciliation exceptions', count: openExceptions.length, tone: 'violet', href: 'reconciliation' },
      { label: 'Outbox pending', count: outbox.filter(event => event.status === 'pending').length, tone: 'blue', href: 'operations' },
      { label: 'Outbox dead letter', count: outbox.filter(event => event.status === 'dead-letter').length, tone: 'amber', href: 'operations' },
    ];
  }

  operationalSnapshot() {
    return {
      queues: this.queues(),
      outbox: this.store.listOutbox(),
      exceptions: new ReconciliationService(this.store).listExceptions(),
      journals: this.store.listJournals(),
      generatedAt: new Date().toISOString(),
    };
  }

  approvalQueue() {
    return this.store.listPayments().filter(payment => payment.status === 'Approval required' && payment.approvalStatus === 'pending');
  }

  screeningQueue() {
    return this.store.listPayments().filter(payment => payment.status === 'Screening review' && payment.screeningStatus === 'review');
  }
}
