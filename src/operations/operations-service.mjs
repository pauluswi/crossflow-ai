import { memoryStore } from '../store/memory-store.mjs';

export class OperationsService {
  constructor(store = memoryStore) {
    this.store = store;
  }

  queues() {
    return this.store.getDashboardMetrics().queues;
  }
}
