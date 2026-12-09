/**
 * Shared vocabulary and data shapes for the local simulation.
 *
 * @typedef {'ID → EU' | 'EU → ID' | 'ID → SG' | 'SG → ID'} Corridor
 * @typedef {'Draft' | 'Submitted' | 'Ready for routing' | 'Approval required' | 'Screening review' | 'Rejected' | 'Settled' | 'Network pending' | 'Reconciliation' | 'Returned'} PaymentStatus
 * @typedef {'DRAFT' | 'SUBMITTED' | 'VALIDATING' | 'PENDING_APPROVAL' | 'APPROVED' | 'PENDING_REVIEW' | 'SCREENED' | 'READY_FOR_ROUTING' | 'FX_QUOTED' | 'ROUTED' | 'DISPATCHED' | 'NETWORK_PENDING' | 'SETTLEMENT_PENDING' | 'SETTLED' | 'RECONCILIATION_PENDING' | 'RECONCILED' | 'RETURNED' | 'REJECTED'} LifecycleState
 * @typedef {'Low' | 'Review' | 'Elevated'} RiskLevel
 * @typedef {Object} Payment
 * @property {string} id
 * @property {string} debtor
 * @property {string} creditor
 * @property {Corridor} corridor
 * @property {string} source
 * @property {string} target
 * @property {string} amount Decimal string; keep money out of binary floating-point arithmetic.
 * @property {PaymentStatus} status
 * @property {string} updated Human-readable fixture age for the current demo table.
 * @property {string} createdAt ISO-8601 creation timestamp used for date filtering.
 * @property {string} updatedAt ISO-8601 latest update timestamp.
 * @property {RiskLevel} risk
 * @property {string} route
 * @property {string} scenario Stable local simulator scenario key.
 *
 * @typedef {Object} AuditEvent
 * @property {string} id Stable event identifier.
 * @property {string} paymentId Payment aggregate identifier.
 * @property {string} type Business event name, such as payment.submitted or screening.review-required.
 * @property {string} actorId User or local simulator that caused the event.
 * @property {string} occurredAt ISO-8601 timestamp.
 * @property {string} reason Human-readable reason or scenario context.
 * @property {string} correlationId Request/workflow correlation identifier.
 * @property {LifecycleState} [previousStatus] Present when a lifecycle status changes.
 * @property {LifecycleState} [newStatus] Present when a lifecycle status changes.
 *
 * @typedef {Object} ApiErrorBody
 * @property {{code: string, message: string, requestId: string, details?: unknown}} error
 */

export const PAYMENT_STATUSES = Object.freeze([
  'Draft',
  'Submitted',
  'Ready for routing',
  'Rejected',
  'Settled',
  'Screening review',
  'Network pending',
  'Reconciliation',
  'Approval required',
  'Returned',
]);

export const CORRIDORS = Object.freeze(['ID → EU', 'EU → ID', 'ID → SG', 'SG → ID']);

export const API_ERROR_CODES = Object.freeze({
  BAD_REQUEST: 'bad_request',
  FORBIDDEN: 'forbidden',
  NOT_FOUND: 'not_found',
  METHOD_NOT_ALLOWED: 'method_not_allowed',
  IDEMPOTENCY_CONFLICT: 'idempotency_conflict',
  PAYMENT_NOT_DRAFT: 'payment_not_draft',
  QUOTE_EXPIRED: 'quote_expired',
  MAKER_CHECKER_VIOLATION: 'maker_checker_violation',
  MAKER_MISMATCH: 'maker_mismatch',
  APPROVAL_NOT_PENDING: 'approval_not_pending',
  SCREENING_NOT_PENDING: 'screening_not_pending',
  PAYMENT_CONTROLS_PENDING: 'payment_controls_pending',
  ROUTE_INELIGIBLE: 'route_ineligible',
  ROUTE_SELECTION_REQUIRED: 'route_selection_required',
  NETWORK_ALREADY_DISPATCHED: 'network_already_dispatched',
  NETWORK_NOT_DISPATCHED: 'network_not_dispatched',
  OUTBOX_EVENT_NOT_PENDING: 'outbox_event_not_pending',
  PAYMENT_NOT_SETTLED: 'payment_not_settled',
  INTERNAL_ERROR: 'internal_error',
});
