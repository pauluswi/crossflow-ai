import { memoryStore } from '../store/memory-store.mjs';

export class AnalyticsService {
  constructor(store = memoryStore) {
    this.store = store;
  }

  dashboard() {
    const payments = this.store.listPayments();
    const metrics = this.store.getDashboardMetrics();
    const settled = payments.filter(payment => payment.status === 'Settled').length;
    return {
      totals: {
        processed: metrics.processed,
        value: metrics.value,
        settled: `${settled} of ${payments.length}`,
        successRate: metrics.successRate,
        medianTime: metrics.medianTime,
      },
      corridors: metrics.corridors,
      volumes: metrics.volumes,
      queues: metrics.queues,
      payments: payments.slice(0, 5),
    };
  }
}
