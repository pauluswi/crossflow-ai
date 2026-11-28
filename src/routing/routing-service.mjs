import { API_ERROR_CODES } from '../contracts.mjs';
import { ApiError } from '../http/api-error.mjs';
import { memoryStore } from '../store/memory-store.mjs';
import { PaymentService, appendAuditEvent, timelineFor } from '../payments/payment-service.mjs';

const routeProfiles = Object.freeze({
  'ID → EU': [
    { id: 'eu-sepa-handoff', name: 'Correspondent + SEPA hand-off', fee: '25000', currency: 'IDR', max: '10000000000', fxImpactBps: 18, settlementWindow: '2–4 hours', cutOff: '16:00 WIB', rank: 1, reasons: ['EUR clearing reachability available', 'Within corridor amount limit'] },
    { id: 'eu-correspondent-standard', name: 'Standard correspondent chain', fee: '18000', currency: 'IDR', max: '50000000000', fxImpactBps: 34, settlementWindow: '8–16 hours', cutOff: '18:00 WIB', rank: 2, reasons: ['Configured intermediary chain available', 'Longer simulated settlement window'] },
  ],
  'EU → ID': [
    { id: 'eu-id-local-clearing', name: 'Correspondent + Indonesia domestic settlement', fee: '12.50', currency: 'EUR', max: '500000', fxImpactBps: 22, settlementWindow: '4–8 hours', cutOff: '15:30 CET', rank: 1, reasons: ['Indonesian beneficiary bank reachable', 'Within corridor amount limit'] },
    { id: 'eu-id-standard-chain', name: 'Standard correspondent chain', fee: '8.00', currency: 'EUR', max: '2000000', fxImpactBps: 38, settlementWindow: '12–24 hours', cutOff: '17:00 CET', rank: 2, reasons: ['Lower route fee', 'Additional intermediary hand-off'] },
  ],
  'ID → SG': [
    { id: 'sg-fast-local', name: 'Singapore local-rail hand-off', fee: '25000', currency: 'IDR', max: '25000000000', fxImpactBps: 16, settlementWindow: '1–3 hours', cutOff: '17:00 WIB', rank: 1, reasons: ['Configured Singapore local-rail participant', 'Fastest eligible corridor route'] },
    { id: 'sg-correspondent', name: 'Singapore correspondent route', fee: '40000', currency: 'IDR', max: '50000000000', fxImpactBps: 29, settlementWindow: '6–12 hours', cutOff: '18:00 WIB', rank: 2, reasons: ['Alternative correspondent path', 'Wider operating window'] },
  ],
  'SG → ID': [
    { id: 'sg-id-fast-local', name: 'Singapore local rail + Indonesia settlement', fee: '12.00', currency: 'SGD', max: '2000000', fxImpactBps: 19, settlementWindow: '2–5 hours', cutOff: '17:00 SGT', rank: 1, reasons: ['Local-rail source hand-off available', 'Within corridor amount limit'] },
    { id: 'sg-id-correspondent', name: 'Correspondent banking route', fee: '18.00', currency: 'SGD', max: '5000000', fxImpactBps: 33, settlementWindow: '8–16 hours', cutOff: '18:00 SGT', rank: 2, reasons: ['Alternative intermediary path', 'Longer settlement window'] },
  ],
});

function amountInMinorUnits(amount, currency) {
  const scale = currency === 'IDR' ? 0 : 2;
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
}

function normalizeFee(fee, currency) {
  const scale = currency === 'IDR' ? 0 : 2;
  const [whole, fraction = ''] = fee.split('.');
  if (!scale) return whole;
  return `${whole}.${(fraction + '00').slice(0, 2)}`;
}

function requireManualReason(reason) {
  if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
    throw ApiError.badRequest('A manual route override reason of 5–500 characters is required.', { field: 'reason', minLength: 5, maxLength: 500 });
  }
  return reason.trim();
}

export class RoutingService {
  constructor(store = memoryStore, paymentService = new PaymentService(store)) {
    this.store = store;
    this.paymentService = paymentService;
  }

  evaluate(paymentId) {
    const payment = this.paymentService.assertReadyForRouting(paymentId);
    const profiles = routeProfiles[payment.corridor] || [];
    const amount = amountInMinorUnits(payment.amount, payment.source);
    const candidates = profiles.map(profile => {
      const eligible = amount <= amountInMinorUnits(profile.max, profile.currency);
      return {
        id: profile.id,
        name: profile.name,
        eligible,
        feeAmount: normalizeFee(profile.fee, payment.source),
        feeCurrency: payment.source,
        fxImpactBps: profile.fxImpactBps,
        estimatedSettlement: profile.settlementWindow,
        cutOff: profile.cutOff,
        reasonCodes: eligible ? profile.reasons : ['Amount exceeds configured route limit'],
        policyRank: profile.rank,
      };
    });
    const recommended = candidates.filter(candidate => candidate.eligible).sort((a, b) => a.policyRank - b.policyRank)[0] || null;
    return {
      paymentId,
      corridor: payment.corridor,
      amount: payment.amount,
      currency: payment.source,
      candidates,
      recommendedRouteId: recommended?.id || null,
      selection: payment.routeSelection || null,
      evaluatedAt: new Date().toISOString(),
      deterministic: true,
    };
  }

  select(paymentId, { routeId, reason = '' }, actorId) {
    const evaluation = this.evaluate(paymentId);
    const candidate = evaluation.candidates.find(route => route.id === routeId);
    if (!candidate) throw ApiError.badRequest('Route ID is not configured for this corridor.', { field: 'routeId' });
    if (!candidate.eligible) throw ApiError.conflict(API_ERROR_CODES.ROUTE_INELIGIBLE, 'The selected route is not eligible for this payment.', { routeId, reasonCodes: candidate.reasonCodes });
    const routeReason = routeId === evaluation.recommendedRouteId ? '' : requireManualReason(reason);
    let payment = this.store.listPayments().find(entry => entry.id === paymentId);
    if (!Array.isArray(payment.auditTrail)) payment = { ...payment, auditTrail: timelineFor(payment) };
    const now = new Date();
    const selection = {
      routeId,
      routeName: candidate.name,
      actorId,
      selectedAt: now.toISOString(),
      manualOverride: routeId !== evaluation.recommendedRouteId,
      reason: routeReason || `Selected by deterministic corridor policy (rank ${candidate.policyRank}).`,
      feeAmount: candidate.feeAmount,
      feeCurrency: candidate.feeCurrency,
      fxImpactBps: candidate.fxImpactBps,
      estimatedSettlement: candidate.estimatedSettlement,
    };
    let updated = this.store.updatePayment(paymentId, { auditTrail: payment.auditTrail, route: candidate.name, routeSelection: selection, updated: 'just now', updatedAt: now.toISOString() });
    updated.auditTrail = appendAuditEvent({ ...payment, ...updated }, {
      type: selection.manualOverride ? 'payment.route-overridden' : 'payment.route-selected',
      label: selection.manualOverride ? 'Route manually overridden' : 'Route selected by policy',
      actorId,
      reason: selection.reason,
      previousStatus: 'READY_FOR_ROUTING',
      newStatus: 'READY_FOR_ROUTING',
      occurredAt: now,
    });
    return this.store.updatePayment(paymentId, { auditTrail: updated.auditTrail });
  }
}
