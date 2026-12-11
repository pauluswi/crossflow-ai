import { randomUUID } from 'node:crypto';
import { API_ERROR_CODES, CORRIDORS, PAYMENT_STATUSES } from '../contracts.mjs';
import { ApiError } from '../http/api-error.mjs';
import { createIndicativeQuote, validateAndNormalizeInstruction } from '../fx/mock-fx-provider.mjs';
import { MockScreeningProvider } from '../compliance/mock-screening-provider.mjs';
import { MockNetworkSimulator } from '../network/mock-network-simulator.mjs';
import { memoryStore } from '../store/memory-store.mjs';
import { LedgerService } from '../ledger/ledger-service.mjs';

const PAGE_SIZES = [5, 10, 25, 50];

export function timelineFor(payment) {
  if (Array.isArray(payment.auditTrail)) return payment.auditTrail;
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

export function appendAuditEvent(payment, { type, label, actorId, reason, previousStatus, newStatus, occurredAt = new Date() }) {
  const sequence = (payment.auditTrail?.length || 0) + 1;
  return [...(payment.auditTrail || []), {
    id: `${payment.id}-EVT-${String(sequence).padStart(2, '0')}`,
    paymentId: payment.id,
    type,
    label,
    actorId,
    occurredAt: occurredAt.toISOString(),
    reason,
    correlationId: `CORR-${payment.id.slice(-5)}`,
    ...(previousStatus ? { previousStatus } : {}),
    ...(newStatus ? { newStatus } : {}),
  }];
}

function meetsApprovalThreshold(payment) {
  const thresholdsMinor = { IDR: 1_000_000_000n, EUR: 10_000_000n, SGD: 15_000_000n };
  const scale = payment.source === 'IDR' ? 0 : 2;
  const [whole, fraction = ''] = payment.amount.split('.');
  const amountMinor = BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
  return amountMinor >= thresholdsMinor[payment.source];
}

function requireDecisionReason(reason, label = 'Decision') {
  if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
    throw ApiError.badRequest(`A ${label.toLowerCase()} reason of 5–500 characters is required.`, { field: 'reason', minLength: 5, maxLength: 500 });
  }
  return reason.trim();
}

function messageReferences(payment) {
  const suffix = payment.id.slice(-5);
  const generatedNetworkMessage = payment.networkInstruction?.message;
  return [
    { type: 'pain.001', messageId: `MSG-PAIN001-${suffix}`, direction: 'Inbound', status: 'Validated', networkReference: null },
    generatedNetworkMessage
      ? { ...generatedNetworkMessage, direction: 'Outbound', networkReference: payment.networkInstruction.networkReference }
      : { type: 'pacs.008', messageId: `MSG-PACS008-${suffix}`, direction: 'Outbound', status: ['approval', 'review', 'payment-initiation'].includes(payment.scenario) ? 'Not generated' : 'Generated · fixture reference', networkReference: ['approval', 'review', 'payment-initiation'].includes(payment.scenario) ? null : `SIM-NET-${suffix}` },
  ];
}

export class PaymentService {
  constructor(store = memoryStore, screeningProvider = new MockScreeningProvider(), networkSimulator = new MockNetworkSimulator(), ledgerService = new LedgerService(store)) {
    this.store = store;
    this.screeningProvider = screeningProvider;
    this.networkSimulator = networkSimulator;
    this.ledgerService = ledgerService;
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
    const settlementJournal = this.store.listJournals().find(journal => journal.paymentId === id && journal.type === 'settlement');
    return { ...payment, settlementJournalId: settlementJournal?.id || null, timeline: timelineFor(payment), messages: messageReferences(payment) };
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

  createDraft(instruction, actorId = 'USR-MAKER-01') {
    const now = new Date();
    let payment = {
      id: `CF-2026-${randomUUID().slice(0, 6).toUpperCase()}`,
      ...validateAndNormalizeInstruction(instruction),
      updated: 'just now',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      createdBy: actorId,
      approvalRequired: false,
      approvalStatus: 'not_evaluated',
      screeningStatus: 'not_screened',
    };
    payment.auditTrail = appendAuditEvent(payment, {
      type: 'payment.created', label: 'Payment draft created', actorId,
      reason: 'Maker saved a validated payment instruction as a draft.', newStatus: 'DRAFT', occurredAt: now,
    });
    return this.store.createPayment(payment);
  }

  submit(paymentId, actorId = 'USR-MAKER-01') {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (payment.status !== 'Draft') {
      throw ApiError.conflict(API_ERROR_CODES.PAYMENT_NOT_DRAFT, 'Only a draft payment can be submitted.', { currentStatus: payment.status });
    }
    if (payment.createdBy !== actorId) {
      throw ApiError.conflict(API_ERROR_CODES.MAKER_MISMATCH, 'Only the payment maker who created this draft can submit it.');
    }
    if (Date.parse(payment.quote.validUntil) <= Date.now()) {
      throw ApiError.conflict(API_ERROR_CODES.QUOTE_EXPIRED, 'The simulated FX quote expired. Refresh the quote before submitting.');
    }
    const now = new Date();
    const screening = this.screeningProvider.screen({ creditor: payment.creditor, creditorAccount: payment.creditorAccount, now });
    const approvalRequired = meetsApprovalThreshold(payment);
    const status = screening.status === 'review' ? 'Screening review' : approvalRequired ? 'Approval required' : 'Ready for routing';
    let updated = {
      ...payment,
      status,
      updated: 'just now',
      updatedAt: now.toISOString(),
      screening,
      screeningStatus: screening.status,
      approvalRequired,
      approvalStatus: approvalRequired ? 'pending' : 'not_required',
      risk: screening.status === 'review' ? 'Review' : payment.risk,
      ...(screening.status === 'review' ? { caseId: `CASE-${payment.id}` } : {}),
    };
    updated.auditTrail = appendAuditEvent(updated, {
      type: 'payment.submitted', label: 'Payment submitted', actorId,
      reason: 'Maker submitted the draft for validation and control checks.', previousStatus: 'DRAFT', newStatus: 'SUBMITTED', occurredAt: now,
    });
    updated.auditTrail = appendAuditEvent(updated, {
      type: 'payment.validated', label: 'Validation completed', actorId: 'SVC-PAYMENT',
      reason: 'Required fields, amount limits, and corridor rules passed.', previousStatus: 'SUBMITTED', newStatus: 'VALIDATING', occurredAt: now,
    });
    updated.auditTrail = appendAuditEvent(updated, {
      type: 'payment.screening-completed', label: screening.status === 'review' ? 'Screening review required' : 'Screening cleared', actorId: screening.provider,
      reason: screening.signals.length ? screening.signals.join('; ') : 'No configured synthetic screening pattern matched.', previousStatus: 'VALIDATING', newStatus: screening.status === 'review' ? 'PENDING_REVIEW' : 'SCREENED', occurredAt: now,
    });
    if (screening.status === 'review') {
      updated.auditTrail = appendAuditEvent(updated, {
        type: 'operations.case-created', label: 'Compliance case created', actorId: 'SVC-OPERATIONS',
        reason: `Case ${updated.caseId} created for analyst review.`, previousStatus: 'PENDING_REVIEW', newStatus: 'PENDING_REVIEW', occurredAt: now,
      });
    } else if (approvalRequired) {
      updated.auditTrail = appendAuditEvent(updated, {
        type: 'payment.approval-requested', label: 'Checker approval requested', actorId: 'SVC-POLICY',
        reason: `Amount meets the ${payment.source} maker-checker threshold.`, previousStatus: 'SCREENED', newStatus: 'PENDING_APPROVAL', occurredAt: now,
      });
    } else {
      updated.auditTrail = appendAuditEvent(updated, {
        type: 'payment.ready-for-routing', label: 'Ready for routing', actorId: 'SVC-POLICY',
        reason: 'Screening cleared and no checker approval threshold applies.', previousStatus: 'SCREENED', newStatus: 'READY_FOR_ROUTING', occurredAt: now,
      });
    }
    return this.store.updatePayment(paymentId, updated);
  }

  decideApproval(paymentId, { decision, reason }, actorId) {
    let payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (!Array.isArray(payment.auditTrail)) payment = { ...payment, auditTrail: timelineFor(payment) };
    if (payment.status !== 'Approval required' || payment.approvalStatus !== 'pending') {
      throw ApiError.conflict(API_ERROR_CODES.APPROVAL_NOT_PENDING, 'This payment is not waiting for checker approval.', { currentStatus: payment.status });
    }
    if (payment.createdBy === actorId) {
      throw ApiError.conflict(API_ERROR_CODES.MAKER_CHECKER_VIOLATION, 'The payment maker cannot approve their own payment.');
    }
    if (!['approve', 'reject'].includes(decision)) {
      throw ApiError.badRequest('Decision must be approve or reject.', { field: 'decision', allowedValues: ['approve', 'reject'] });
    }
    const cleanReason = requireDecisionReason(reason);
    const now = new Date();
    const approved = decision === 'approve';
    const status = approved ? 'Ready for routing' : 'Rejected';
    let updated = this.store.updatePayment(paymentId, {
      status, auditTrail: payment.auditTrail, approvalStatus: approved ? 'approved' : 'rejected', approval: { decision, reason: cleanReason, actorId, decidedAt: now.toISOString() }, updated: 'just now', updatedAt: now.toISOString(),
    });
    updated.auditTrail = appendAuditEvent(updated, {
      type: approved ? 'payment.approval-approved' : 'payment.approval-rejected', label: approved ? 'Checker approved payment' : 'Checker rejected payment', actorId,
      reason: cleanReason, previousStatus: 'PENDING_APPROVAL', newStatus: approved ? 'READY_FOR_ROUTING' : 'REJECTED', occurredAt: now,
    });
    return this.store.updatePayment(paymentId, { auditTrail: updated.auditTrail });
  }

  decideScreening(paymentId, { decision, reason }, actorId) {
    let payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (!Array.isArray(payment.auditTrail)) payment = { ...payment, auditTrail: timelineFor(payment) };
    if (payment.status !== 'Screening review' || payment.screeningStatus !== 'review') {
      throw ApiError.conflict(API_ERROR_CODES.SCREENING_NOT_PENDING, 'This payment is not waiting for compliance disposition.', { currentStatus: payment.status });
    }
    if (!['clear', 'reject'].includes(decision)) {
      throw ApiError.badRequest('Decision must be clear or reject.', { field: 'decision', allowedValues: ['clear', 'reject'] });
    }
    const cleanReason = requireDecisionReason(reason);
    const now = new Date();
    const cleared = decision === 'clear';
    const status = cleared ? (payment.approvalRequired ? 'Approval required' : 'Ready for routing') : 'Rejected';
    let updated = this.store.updatePayment(paymentId, {
      status,
      auditTrail: payment.auditTrail,
      screeningStatus: cleared ? 'cleared_by_analyst' : 'rejected',
      screeningDisposition: { decision, reason: cleanReason, actorId, decidedAt: now.toISOString() },
      updated: 'just now', updatedAt: now.toISOString(),
    });
    updated.auditTrail = appendAuditEvent(updated, {
      type: cleared ? 'compliance.screening-cleared' : 'compliance.screening-rejected', label: cleared ? 'Analyst cleared screening review' : 'Analyst rejected payment', actorId,
      reason: cleanReason, previousStatus: 'PENDING_REVIEW', newStatus: cleared ? (payment.approvalRequired ? 'PENDING_APPROVAL' : 'READY_FOR_ROUTING') : 'REJECTED', occurredAt: now,
    });
    return this.store.updatePayment(paymentId, { auditTrail: updated.auditTrail });
  }

  assertReadyForRouting(paymentId) {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    const screeningCleared = ['clear', 'cleared_by_analyst', 'not_required'].includes(payment.screeningStatus);
    const approvalCleared = ['approved', 'not_required'].includes(payment.approvalStatus);
    if (payment.status !== 'Ready for routing' || !screeningCleared || !approvalCleared) {
      throw ApiError.conflict(API_ERROR_CODES.PAYMENT_CONTROLS_PENDING, 'Payment cannot be routed until screening and approval controls are clear.', {
        status: payment.status, screeningStatus: payment.screeningStatus, approvalStatus: payment.approvalStatus,
      });
    }
    return payment;
  }

  dispatch(paymentId, scenarioKey, actorId) {
    const existingPayment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!existingPayment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (existingPayment.networkInstruction) throw ApiError.conflict(API_ERROR_CODES.NETWORK_ALREADY_DISPATCHED, 'This payment already has a simulator instruction. Do not resubmit it.');
    const payment = this.assertReadyForRouting(paymentId);
    if (!payment.routeSelection) throw ApiError.conflict(API_ERROR_CODES.ROUTE_SELECTION_REQUIRED, 'Select an eligible route before dispatching the payment.');
    const now = new Date();
    const networkInstruction = this.networkSimulator.dispatch(payment, scenarioKey, now);
    let updated = this.store.updatePayment(paymentId, {
      status: networkInstruction.paymentStatus,
      networkStatus: networkInstruction.networkStatus,
      networkInstruction,
      networkReference: networkInstruction.networkReference,
      ...(scenarioKey === 'timeout' ? { caseId: `CASE-${paymentId}-TIMEOUT` } : {}),
      updated: 'just now',
      updatedAt: now.toISOString(),
    });
    updated.auditTrail = appendAuditEvent(updated, {
      type: 'payment.dispatched', label: 'Instruction dispatched to local network simulator', actorId,
      reason: `Scenario ${scenarioKey}; reference ${networkInstruction.networkReference}.`,
      previousStatus: 'READY_FOR_ROUTING', newStatus: 'DISPATCHED', occurredAt: now,
    });
    const outcomeEvents = {
      accepted: [['payment.network-accepted', 'Simulator accepted · settlement pending', 'MOCK-NETWORK', 'DISPATCHED', 'NETWORK_PENDING']],
      pending: [['payment.network-pending', 'Simulator returned pending acknowledgement', 'MOCK-NETWORK', 'DISPATCHED', 'NETWORK_PENDING']],
      timeout: [['payment.network-timeout', 'Simulator dispatch timed out · outcome unknown', 'MOCK-NETWORK', 'DISPATCHED', 'NETWORK_PENDING']],
      rejected: [['payment.network-rejected', 'Simulator rejected instruction', 'MOCK-NETWORK', 'DISPATCHED', 'REJECTED']],
      returned: [
        ['payment.network-accepted', 'Simulator accepted instruction', 'MOCK-NETWORK', 'DISPATCHED', 'NETWORK_PENDING'],
        ['payment.returned', 'Simulator returned instruction', 'MOCK-NETWORK', 'NETWORK_PENDING', 'RETURNED'],
      ],
      settled: [
        ['payment.network-accepted', 'Simulator accepted instruction', 'MOCK-NETWORK', 'DISPATCHED', 'NETWORK_PENDING'],
        ['payment.settlement-confirmed', 'Simulated settlement confirmed', 'MOCK-SETTLEMENT', 'NETWORK_PENDING', 'SETTLED'],
      ],
    };
    for (const [type, label, eventActor, previousStatus, newStatus] of outcomeEvents[scenarioKey]) {
      updated.auditTrail = appendAuditEvent(updated, {
        type, label, actorId: eventActor, reason: networkInstruction.reason,
        previousStatus, newStatus, occurredAt: now,
      });
    }
    if (scenarioKey === 'timeout') {
      updated.auditTrail = appendAuditEvent(updated, {
        type: 'operations.case-created', label: 'Ambiguous timeout escalated for investigation', actorId: 'SVC-OPERATIONS',
        reason: `Case ${updated.caseId} created. Query the simulator reference before considering any manual action.`,
        previousStatus: 'NETWORK_PENDING', newStatus: 'NETWORK_PENDING', occurredAt: now,
      });
    }
    const saved = this.store.updatePayment(paymentId, { auditTrail: updated.auditTrail });
    this.store.enqueueOutbox({
      eventId: `EVT-${networkInstruction.networkReference}`,
      eventType: 'payment.network-dispatched',
      eventVersion: 1,
      aggregateId: paymentId,
      correlationId: `CORR-${paymentId.slice(-5)}`,
      occurredAt: now.toISOString(),
      payload: {
        paymentId,
        networkReference: networkInstruction.networkReference,
        scenarioKey,
        networkStatus: networkInstruction.networkStatus,
      },
    });
    this.ledgerService.postSettlement(saved);
    return saved;
  }

  networkStatus(paymentId) {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (!payment.networkInstruction) throw ApiError.conflict(API_ERROR_CODES.NETWORK_NOT_DISPATCHED, 'This payment has no simulator instruction to query.');
    return {
      paymentId,
      networkReference: payment.networkInstruction.networkReference,
      networkStatus: payment.networkInstruction.networkStatus,
      label: payment.networkInstruction.label,
      reason: payment.networkInstruction.reason,
      queriedAt: new Date().toISOString(),
      automaticResubmission: false,
    };
  }

  processReturn(paymentId, { reason }, actorId) {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (payment.status !== 'Settled') {
      throw ApiError.conflict(API_ERROR_CODES.PAYMENT_NOT_SETTLED, 'Only a settled payment can be returned and reversed.', { currentStatus: payment.status });
    }
    const cleanReason = requireDecisionReason(reason, 'Return');
    const returnedAt = new Date();
    const reversalJournal = this.ledgerService.postReturnReversal(payment, { reason: cleanReason, actorId, returnedAt });
    const updated = this.store.updatePayment(paymentId, {
      status: 'Returned',
      returnDetails: { reason: cleanReason, actorId, returnedAt: returnedAt.toISOString(), reversalJournalId: reversalJournal.id },
      updated: 'just now',
      updatedAt: returnedAt.toISOString(),
    });
    updated.auditTrail = appendAuditEvent(updated, {
      type: 'payment.returned',
      label: 'Payment return processed and settlement reversed',
      actorId,
      reason: `${cleanReason} Reversal journal ${reversalJournal.id} reverses ${reversalJournal.reversesJournalId}.`,
      previousStatus: 'SETTLED',
      newStatus: 'RETURNED',
      occurredAt: returnedAt,
    });
    const saved = this.store.updatePayment(paymentId, { auditTrail: updated.auditTrail });
    this.store.enqueueOutbox({
      eventId: `EVT-RETURN-${paymentId}`,
      eventType: 'payment.returned',
      eventVersion: 1,
      aggregateId: paymentId,
      correlationId: `CORR-${paymentId.slice(-5)}`,
      occurredAt: returnedAt.toISOString(),
      payload: { paymentId, reversalJournalId: reversalJournal.id, reversesJournalId: reversalJournal.reversesJournalId },
    });
    return saved;
  }

  refreshQuote(paymentId, actorId = 'USR-MAKER-01') {
    const payment = this.store.listPayments().find(candidate => candidate.id === paymentId);
    if (!payment) throw ApiError.notFound(`Payment ${paymentId} was not found.`);
    if (payment.status !== 'Draft') {
      throw ApiError.conflict(API_ERROR_CODES.PAYMENT_NOT_DRAFT, 'Only a draft payment can receive a refreshed quote.', { currentStatus: payment.status });
    }
    if (payment.createdBy !== actorId) throw ApiError.conflict(API_ERROR_CODES.MAKER_MISMATCH, 'Only the payment maker who created this draft can refresh its quote.');
    const quote = createIndicativeQuote(payment.corridor, payment.amount);
    return this.store.updatePayment(paymentId, { quote, updated: 'just now', updatedAt: new Date().toISOString() });
  }
}
