import { randomUUID } from 'node:crypto';
import { API_ERROR_CODES, CORRIDORS, PAYMENT_STATUSES } from '../contracts.mjs';
import { ApiError } from '../http/api-error.mjs';
import { createIndicativeQuote, validateAndNormalizeInstruction } from '../fx/mock-fx-provider.mjs';
import { memoryStore } from '../store/memory-store.mjs';

const PAGE_SIZES = [5, 10, 25, 50];

function timelineFor(payment) {
  const start = Date.parse(payment.createdAt);
  const events = [];
  let sequence = 0;
  const finish = () => {
    const end = Date.parse(payment.updatedAt);
    if (events.length < 2) return events;
    events.forEach((event, index) => {
      const ratio = index / (events.length - 1);
      event.occurredAt = new Date(start + (end - start) * ratio).toISOString();
    });
    return events;
  };
  const append = (type, label, actorId, reason, previousStatus, newStatus) => {
    sequence += 1;
    events.push({
      id: `${payment.id}-EVT-${String(sequence).padStart(2, '0')}`,
      paymentId: payment.id,
      type,
      label,
      actorId,
      occurredAt: new Date(start + sequence * 5 * 60_000).toISOString(),
      reason,
      correlationId: `CORR-${payment.id.slice(-5)}`,
      ...(previousStatus ? { previousStatus } : {}),
      ...(newStatus ? { newStatus } : {}),
    });
  };

  append('payment.created', 'Payment created', 'USR-MAKER-01', 'Instruction captured in the local simulation.', undefined, 'DRAFT');
  if (payment.scenario === 'payment-initiation') {
    if (payment.status === 'Submitted') {
      append('payment.submitted', 'Payment submitted', 'USR-MAKER-01', 'Maker submitted the draft for downstream review.', 'DRAFT', 'SUBMITTED');
    }
    return finish();
  }
  append('payment.submitted', 'Payment submitted', 'USR-MAKER-01', 'Maker submitted the instruction for processing.', 'DRAFT', 'SUBMITTED');
  append('payment.validated', 'Validation completed', 'SVC-PAYMENT', 'Required fields, amount format, and corridor rules passed.', 'SUBMITTED', 'VALIDATING');
  append('payment.screened', 'Screening completed', 'MOCK-SCREENING', payment.scenario === 'review' ? 'Synthetic fixture matched a review pattern.' : 'No configured synthetic screening pattern matched.', 'VALIDATING', payment.scenario === 'review' ? 'PENDING_REVIEW' : 'SCREENED');

  if (payment.scenario === 'review') return finish();
  if (payment.scenario === 'approval') {
    append('payment.approval-requested', 'Approval requested', 'SVC-POLICY', 'Amount and risk policy require checker approval before dispatch.', 'SCREENED', 'PENDING_APPROVAL');
    return finish();
  }

  append('payment.fx-quoted', 'FX quote attached', 'MOCK-FX', 'Indicative simulated quote stored with this instruction.', 'SCREENED', 'FX_QUOTED');
  append('payment.route-selected', 'Route selected', 'SVC-ROUTING', `Deterministic policy selected ${payment.route}.`, 'FX_QUOTED', 'ROUTED');
  append('payment.dispatched', 'Instruction dispatched', 'MOCK-NETWORK', `Simulated instruction sent through ${payment.route}.`, 'ROUTED', 'DISPATCHED');

  if (payment.scenario === 'pending') {
    append('payment.network-pending', 'Network response pending', 'MOCK-NETWORK', 'Simulator returned a pending acknowledgement.', 'DISPATCHED', 'NETWORK_PENDING');
  } else if (payment.scenario === 'returned') {
    append('payment.accepted', 'Network accepted', 'MOCK-NETWORK', 'Simulator accepted the instruction before returning it.', 'DISPATCHED', 'NETWORK_PENDING');
    append('payment.returned', 'Payment returned', 'MOCK-NETWORK', 'Configured return scenario produced a synthetic return.', 'NETWORK_PENDING', 'RETURNED');
  } else {
    append('payment.accepted', 'Network accepted', 'MOCK-NETWORK', 'Simulator accepted the instruction.', 'DISPATCHED', 'NETWORK_PENDING');
    append('payment.settlement-pending', 'Awaiting settlement', 'SVC-ORCHESTRATOR', 'Network acceptance received; settlement confirmation is pending.', 'NETWORK_PENDING', 'SETTLEMENT_PENDING');
    append('payment.settled', 'Settlement confirmed', 'MOCK-SETTLEMENT', 'Configured simulator settlement event received.', 'SETTLEMENT_PENDING', 'SETTLED');
    if (payment.scenario === 'reconciliation') {
      append('reconciliation.pending', 'Reconciliation pending', 'SVC-RECON', 'Statement entry awaits analyst matching.', 'SETTLED', 'RECONCILIATION_PENDING');
    }
  }
  return finish();
}

function messageReferences(payment) {
  const suffix = payment.id.slice(-5);
  return [
    { type: 'pain.001', messageId: `MSG-PAIN001-${suffix}`, direction: 'Inbound', status: 'Validated', networkReference: null },
    { type: 'pacs.008', messageId: `MSG-PACS008-${suffix}`, direction: 'Outbound', status: ['approval', 'review', 'payment-initiation'].includes(payment.scenario) ? 'Not generated' : 'Generated', networkReference: ['approval', 'review', 'payment-initiation'].includes(payment.scenario) ? null : `SIM-NET-${suffix}` },
  ];
}

export class PaymentService {
  constructor(store = memoryStore) {
    this.store = store;
  }

  list({ query = '', status = '', corridor = '', from = '', to = '', page = 1, pageSize = 10 } = {}) {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const matched = this.store.listPayments().filter(payment => {
      const searchable = `${payment.id} ${payment.debtor} ${payment.creditor} ${payment.corridor} ${payment.route} ${payment.amount}`.toLocaleLowerCase();
      const createdDate = payment.createdAt.slice(0, 10);
      return (!normalizedQuery || searchable.includes(normalizedQuery))
        && (!status || payment.status === status)
        && (!corridor || payment.corridor === corridor)
        && (!from || createdDate >= from)
        && (!to || createdDate <= to);
    });

    const start = (page - 1) * pageSize;
    return {
      items: matched.slice(start, start + pageSize),
      total: matched.length,
      page,
      pageSize,
      totalPages: Math.ceil(matched.length / pageSize),
    };
  }

  getById(id) {
    const payment = this.store.listPayments().find(candidate => candidate.id === id);
    if (!payment) throw ApiError.notFound(`Payment ${id} was not found.`);
    return { ...payment, timeline: timelineFor(payment), messages: messageReferences(payment) };
  }

  static isKnownStatus(status) {
    return PAYMENT_STATUSES.includes(status);
  }

  static isKnownCorridor(corridor) {
    return CORRIDORS.includes(corridor);
  }

  static isKnownPageSize(pageSize) {
    return PAGE_SIZES.includes(pageSize);
  }

  quote(corridor, amount) {
    return createIndicativeQuote(corridor, amount);
  }

  createDraft(instruction) {
    const now = new Date();
    const payment = {
      id: `CF-2026-${randomUUID().slice(0, 6).toUpperCase()}`,
      ...validateAndNormalizeInstruction(instruction),
      updated: 'just now',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    return this.store.createPayment(payment);
  }

  submit(paymentId) {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (payment.status !== 'Draft') {
      throw ApiError.conflict(API_ERROR_CODES.PAYMENT_NOT_DRAFT, 'Only a draft payment can be submitted.', { currentStatus: payment.status });
    }
    if (Date.parse(payment.quote.validUntil) <= Date.now()) {
      throw ApiError.conflict(API_ERROR_CODES.QUOTE_EXPIRED, 'The simulated FX quote expired. Refresh the quote before submitting.');
    }
    const now = new Date();
    return this.store.updatePayment(paymentId, { status: 'Submitted', updated: 'just now', updatedAt: now.toISOString() });
  }

  refreshQuote(paymentId) {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (payment.status !== 'Draft') {
      throw ApiError.conflict(API_ERROR_CODES.PAYMENT_NOT_DRAFT, 'Only a draft payment can receive a refreshed quote.', { currentStatus: payment.status });
    }
    const quote = createIndicativeQuote(payment.corridor, payment.amount);
    return this.store.updatePayment(paymentId, { quote, updated: 'just now', updatedAt: new Date().toISOString() });
  }
}
