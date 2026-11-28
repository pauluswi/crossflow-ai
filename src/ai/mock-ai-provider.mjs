import { memoryStore } from '../store/memory-store.mjs';

/** Local deterministic provider. Results are illustrative advice, never commands. */
export class MockAiProvider {
  constructor(store = memoryStore) {
    this.store = store;
  }

  listInsights() {
    return this.store.listAiInsights();
  }
}
