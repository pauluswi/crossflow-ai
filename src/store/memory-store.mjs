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
    outbox: [],
    journals: [],
    statements: [],
    reconciliationExceptions: [],
    riskAssessments: [],
    aiAuditLog: [],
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
  enqueueOutbox(event) {
    if (!state) state = freshState();
    const existing = state.outbox.find(item => item.eventId === event.eventId);
    if (existing) return structuredClone(existing);
    const record = { ...event, status: 'pending', attempts: 0, createdAt: new Date().toISOString(), deliveredAt: null, lastError: null };
    state.outbox.push(record);
    return structuredClone(record);
  },
  listOutbox() {
    if (!state) state = freshState();
    return structuredClone(state.outbox);
  },
  createJournal(journal) {
    if (!state) state = freshState();
    const existing = state.journals.find(item => item.paymentId === journal.paymentId && item.type === journal.type);
    if (existing) return structuredClone(existing);
    state.journals.push(structuredClone(journal));
    return structuredClone(journal);
  },
  listJournals() {
    if (!state) state = freshState();
    return structuredClone(state.journals);
  },
  createStatement(statement) {
    if (!state) state = freshState();
    if (state.statements.some(item => item.statementId === statement.statementId)) return null;
    state.statements.push(structuredClone(statement));
    return structuredClone(statement);
  },
  listStatements() {
    if (!state) state = freshState();
    return structuredClone(state.statements);
  },
  updateStatementEntry(statementId, entryId, update) {
    if (!state) state = freshState();
    const statement = state.statements.find(item => item.statementId === statementId);
    if (!statement) return null;
    const index = statement.entries.findIndex(entry => entry.entryId === entryId);
    if (index < 0) return null;
    statement.entries[index] = { ...statement.entries[index], ...update };
    return structuredClone(statement.entries[index]);
  },
  ensureReconciliationException(exception) {
    if (!state) state = freshState();
    const existing = state.reconciliationExceptions.find(item => item.exceptionId === exception.exceptionId);
    if (existing) return structuredClone(existing);
    state.reconciliationExceptions.push({ ...exception, status: 'open', assignedTo: null, notes: [], resolution: null, createdAt: new Date().toISOString() });
    return structuredClone(state.reconciliationExceptions.at(-1));
  },
  listReconciliationExceptions() {
    if (!state) state = freshState();
    return structuredClone(state.reconciliationExceptions);
  },
  updateReconciliationException(exceptionId, update) {
    if (!state) state = freshState();
    const index = state.reconciliationExceptions.findIndex(item => item.exceptionId === exceptionId);
    if (index < 0) return null;
    state.reconciliationExceptions[index] = { ...state.reconciliationExceptions[index], ...update };
    return structuredClone(state.reconciliationExceptions[index]);
  },
  upsertRiskAssessment(assessment) {
    if (!state) state = freshState();
    const index = state.riskAssessments.findIndex(item => item.paymentId === assessment.paymentId && item.modelVersion === assessment.modelVersion);
    if (index < 0) state.riskAssessments.push(structuredClone(assessment));
    else state.riskAssessments[index] = structuredClone(assessment);
    return structuredClone(assessment);
  },
  listRiskAssessments() {
    if (!state) state = freshState();
    return structuredClone(state.riskAssessments);
  },
  appendAiAuditRecord(record) {
    if (!state) state = freshState();
    state.aiAuditLog.unshift(structuredClone(record));
    if (state.aiAuditLog.length > 1000) state.aiAuditLog.length = 1000;
    return structuredClone(record);
  },
  listAiAuditLog() {
    if (!state) state = freshState();
    return structuredClone(state.aiAuditLog);
  },
  attemptOutbox(eventId, outcome) {
    if (!state) state = freshState();
    const index = state.outbox.findIndex(item => item.eventId === eventId);
    if (index < 0) return null;
    const current = state.outbox[index];
    if (current.status !== 'pending') return structuredClone(current);
    const attempts = current.attempts + 1;
    const attemptedAt = new Date().toISOString();
    const delivered = outcome === 'delivered';
    const deadLettered = outcome === 'permanent_failure' || (!delivered && attempts >= 3);
    const error = delivered ? null : (outcome === 'permanent_failure' ? 'Simulated permanent delivery failure.' : 'Simulated transient delivery failure.');
    state.outbox[index] = {
      ...current,
      attempts,
      status: delivered ? 'delivered' : deadLettered ? 'dead-letter' : 'pending',
      deliveredAt: delivered ? attemptedAt : null,
      lastError: error,
      attemptHistory: [...(current.attemptHistory || []), { attemptedAt, outcome, error }],
    };
    return structuredClone(state.outbox[index]);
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
