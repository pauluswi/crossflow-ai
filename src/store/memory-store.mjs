import { createSeedDashboardMetrics, createSeedInsights, createSeedPayments } from '../data/seed-data.mjs';

let state;

function freshState() {
  return {
    payments: createSeedPayments(),
    dashboardMetrics: createSeedDashboardMetrics(),
    aiInsights: createSeedInsights(),
  };
}

export const memoryStore = {
  reset() {
    state = freshState();
    return this.snapshot();
  },
  snapshot() {
    if (!state) state = freshState();
    return structuredClone(state);
  },
  listPayments() {
    if (!state) state = freshState();
    return structuredClone(state.payments);
  },
  getDashboardMetrics() {
    if (!state) state = freshState();
    return structuredClone(state.dashboardMetrics);
  },
  listAiInsights() {
    if (!state) state = freshState();
    return structuredClone(state.aiInsights);
  },
};
