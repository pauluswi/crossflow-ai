import { createSeedDashboardMetrics, createSeedInsights, createSeedPayments } from '../data/seed-data.mjs';
import { ApiError } from '../http/api-error.mjs';
import { API_ERROR_CODES } from '../contracts.mjs';

let state;

function freshState() {
  return {
    payments: createSeedPayments(),
    dashboardMetrics: createSeedDashboardMetrics(),
    aiInsights: createSeedInsights(),
    idempotency: new Map(),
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
  createPayment(payment) {
    if (!state) state = freshState();
    state.payments.unshift(payment);
    return structuredClone(payment);
  },
  updatePayment(paymentId, update) {
    if (!state) state = freshState();
    const index = state.payments.findIndex(payment => payment.id === paymentId);
    if (index < 0) return null;
    state.payments[index] = { ...state.payments[index], ...update };
    return structuredClone(state.payments[index]);
  },
  executeIdempotently(key, fingerprint, operation) {
    if (!state) state = freshState();
    const existing = state.idempotency.get(key);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw ApiError.conflict(API_ERROR_CODES.IDEMPOTENCY_CONFLICT, 'This idempotency key was already used for a different request.');
      }
      return structuredClone(existing.response);
    }
    const response = operation();
    state.idempotency.set(key, { fingerprint, response: structuredClone(response) });
    return structuredClone(response);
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
