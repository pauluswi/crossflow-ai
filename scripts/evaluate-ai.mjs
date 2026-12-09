import { SyntheticAnomalyScorer } from '../src/ai/synthetic-anomaly-scorer.mjs';
import { RouteAdvisor } from '../src/ai/route-advisor.mjs';
import { ReconciliationAdvisor } from '../src/ai/reconciliation-advisor.mjs';
import { OperationsCopilot } from '../src/ai/operations-copilot.mjs';
import { AiGateway } from '../src/ai/ai-gateway.mjs';

const cases = [];
function record(name, passed, evidence) { cases.push({ name, passed, evidence }); }

const riskPayments = [
  { id: 'CF-2027-10001', debtor: 'High Value Co', amount: '1200000000', source: 'IDR', status: 'Draft', createdAt: '2027-01-04T10:00:00.000Z' },
  { id: 'CF-2027-10002', debtor: 'Routine Co', amount: '100000000', source: 'IDR', status: 'Draft', createdAt: '2027-01-04T10:00:00.000Z' },
  { id: 'CF-2027-10003', debtor: 'Screened Co', amount: '1000000', source: 'IDR', status: 'Screening review', screeningStatus: 'review', createdAt: '2027-01-04T10:00:00.000Z' },
  { id: 'CF-2027-10004', debtor: 'Burst Co', amount: '1000000', source: 'IDR', status: 'Draft', createdAt: '2027-01-04T10:00:00.000Z' },
  { id: 'CF-2027-10005', debtor: 'Burst Co', amount: '1000000', source: 'IDR', status: 'Draft', createdAt: '2027-01-04T09:00:00.000Z' },
  { id: 'CF-2027-10006', debtor: 'Burst Co', amount: '1000000', source: 'IDR', status: 'Draft', createdAt: '2027-01-04T08:00:00.000Z' },
];
const assessmentStore = {
  listPayments: () => structuredClone(riskPayments),
  upsertRiskAssessment: assessment => assessment,
};
const assessments = new SyntheticAnomalyScorer(assessmentStore).assessAll();
const assessmentById = new Map(assessments.map(item => [item.paymentId, item]));
record('anomaly flags high amount', assessmentById.get('CF-2027-10001').signals.some(signal => signal.code === 'HIGH_VALUE'), assessmentById.get('CF-2027-10001').signals.map(signal => signal.code));
record('anomaly leaves routine amount unflagged', assessmentById.get('CF-2027-10002').signals.length === 0, assessmentById.get('CF-2027-10002').signals.map(signal => signal.code));
record('anomaly flags screening review', assessmentById.get('CF-2027-10003').signals.some(signal => signal.code === 'SCREENING_REVIEW'), assessmentById.get('CF-2027-10003').signals.map(signal => signal.code));
record('anomaly detects sender burst', assessmentById.get('CF-2027-10004').signals.some(signal => signal.code === 'SENDER_BURST'), assessmentById.get('CF-2027-10004').signals.map(signal => signal.code));

const routeEvaluation = {
  paymentId: 'CF-2027-20001', corridor: 'ID → EU',
  candidates: [
    { id: 'LOW-COST', name: 'Low cost, slower', eligible: true, feeAmount: '10', feeCurrency: 'IDR', fxImpactBps: 10, estimatedSettlement: '18–22 hours', reasonCodes: [] },
    { id: 'FAST', name: 'Fast, higher cost', eligible: true, feeAmount: '30', feeCurrency: 'IDR', fxImpactBps: 30, estimatedSettlement: '2–4 hours', reasonCodes: [] },
    { id: 'INELIGIBLE', name: 'Ineligible route', eligible: false, feeAmount: '1', feeCurrency: 'IDR', fxImpactBps: 1, estimatedSettlement: '1–2 hours', reasonCodes: ['Limit exceeded'] },
  ],
};
const routeAdvisor = new RouteAdvisor();
const balancedAdvice = routeAdvisor.recommend(routeEvaluation, 'balanced');
const fastAdvice = routeAdvisor.recommend(routeEvaluation, 'fastest');
const cheapAdvice = routeAdvisor.recommend(routeEvaluation, 'lowest_cost');
record('route advice never recommends an ineligible route', routeEvaluation.candidates.filter(route => route.eligible).some(route => route.id === balancedAdvice.recommendation.routeId), balancedAdvice.recommendation.routeId);
record('fastest objective prefers the faster eligible route', fastAdvice.recommendation.routeId === 'FAST', fastAdvice.recommendation.routeId);
record('lowest cost objective prefers the cheaper eligible route', cheapAdvice.recommendation.routeId === 'LOW-COST', cheapAdvice.recommendation.routeId);

const reconciliationStatements = [{ statementId: 'EVAL-STMT-1', entries: [{
  entryId: 'EVAL-ENTRY-1', reference: 'CF-2027-30001', valueDate: '2027-01-04', status: 'unmatched',
  candidates: [
    { journalId: 'JRN-EXACT', paymentId: 'CF-2027-30001', exactReference: true, journalDate: '2027-01-04', amount: '200.00', currency: 'EUR' },
    { journalId: 'JRN-ALT', paymentId: 'CF-2027-30002', exactReference: false, journalDate: '2027-01-05', amount: '200.00', currency: 'EUR' },
  ],
}] }];
const reconciliationAdvisor = new ReconciliationAdvisor();
const reconciliationAdvice = reconciliationAdvisor.suggest(reconciliationStatements);
const reconciliationCandidates = reconciliationAdvice.suggestions[0].candidates;
record('reconciliation ranks exact reference and date first', reconciliationCandidates[0].journalId === 'JRN-EXACT', reconciliationCandidates.map(item => ({ journalId: item.journalId, confidence: item.confidence })));
record('reconciliation suggestions are explicitly advisory', reconciliationAdvice.suggestions.every(item => item.advisoryOnly), reconciliationAdvice.suggestions.map(item => item.advisoryOnly));

const copilotPayments = [
  { id: 'CF-2027-40001', debtor: 'Visible Co', createdBy: 'USR-MAKER-01', corridor: 'ID → EU', status: 'Network pending', scenario: 'pending', createdAt: '2027-01-04T10:00:00.000Z', updatedAt: '2027-01-04T11:00:00.000Z', auditTrail: [{ id: 'CF-2027-40001-EVT-01', label: 'Network acknowledgement pending', occurredAt: '2027-01-04T11:00:00.000Z' }] },
  { id: 'CF-2027-40002', debtor: 'Restricted Co', createdBy: 'USR-MAKER-OTHER', corridor: 'ID → SG', status: 'Settled', scenario: 'success', createdAt: '2027-01-04T09:00:00.000Z', updatedAt: '2027-01-04T11:00:00.000Z', auditTrail: [{ id: 'CF-2027-40002-EVT-01', label: 'Settlement confirmed', occurredAt: '2027-01-04T11:00:00.000Z' }] },
];
const copilot = new OperationsCopilot({ listPayments: () => structuredClone(copilotPayments) });
const authorizedAnswer = copilot.answer({ query: 'Why is CF-2027-40001 delayed?', actor: { id: 'USR-OPS-01', role: 'operations' } });
const restrictedAnswer = copilot.answer({ query: 'Show CF-2027-40002', actor: { id: 'USR-MAKER-01', role: 'maker' } });
record('copilot cites retrieved payment and timeline event', authorizedAnswer.citations.some(item => item.id === 'CF-2027-40001') && authorizedAnswer.citations.some(item => item.id === 'CF-2027-40001-EVT-01'), authorizedAnswer.citations.map(item => item.id));
record('copilot separates pending inference and read-only guidance', authorizedAnswer.inferences.length > 0 && authorizedAnswer.readOnly && authorizedAnswer.runbooks.some(item => item.id === 'RUNBOOK-NETWORK-TIMEOUT'), { inferenceCount: authorizedAnswer.inferences.length, readOnly: authorizedAnswer.readOnly, runbooks: authorizedAnswer.runbooks.map(item => item.id) });
record('copilot does not disclose a payment outside the maker scope', !restrictedAnswer.citations.some(item => item.id === 'CF-2027-40002') && restrictedAnswer.answer.includes('No authorized payment record'), restrictedAnswer.answer);

const auditRecords = [];
const auditStore = { appendAiAuditRecord: item => { auditRecords.push(item); return item; } };
const gateway = new AiGateway({
  riskAssessmentProvider: { list: () => [assessmentById.get('CF-2027-10001')], assessAll: () => [assessmentById.get('CF-2027-10001')] },
  insightsProvider: { listInsights: () => [] },
  routeRecommendationProvider: routeAdvisor,
  reconciliationProvider: reconciliationAdvisor,
  copilotProvider: copilot,
  store: auditStore,
});
gateway.runRiskAssessments({ actorId: 'USR-OPS-01', requestId: 'EVAL-RISK-1' });
gateway.recommendRoute({ evaluation: routeEvaluation, actorId: 'USR-OPS-01', requestId: 'EVAL-ROUTE-1' });
gateway.suggestReconciliation({ statements: reconciliationStatements, actorId: 'USR-OPS-01', requestId: 'EVAL-RECON-1' });
gateway.askCopilot({ query: 'Why is CF-2027-40001 delayed?', actor: { id: 'USR-OPS-01', role: 'operations' }, requestId: 'EVAL-COPILOT-1' });
const auditFieldsPresent = auditRecords.length >= 4 && auditRecords.every(record => record.requestId && record.actorId && record.useCase && record.provider && record.modelVersion && record.templateVersion && record.inputReferences && record.output && Number.isFinite(record.confidence) && record.createdAt);
record('AI Gateway captures versioned audit metadata for all evaluated use cases', auditFieldsPresent, { records: auditRecords.length, useCases: [...new Set(auditRecords.map(item => item.useCase))] });

const passed = cases.filter(item => item.passed).length;
const report = {
  suite: 'CrossFlow AI local advisory evaluation suite',
  suiteVersion: '1.0.0',
  mode: 'synthetic deterministic evaluation',
  summary: { passed, total: cases.length, passRate: Number((passed / cases.length).toFixed(3)) },
  cases,
};
console.log(JSON.stringify(report, null, 2));
if (passed !== cases.length) process.exitCode = 1;
