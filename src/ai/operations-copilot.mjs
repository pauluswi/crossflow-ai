import { ApiError } from '../http/api-error.mjs';
import { memoryStore } from '../store/memory-store.mjs';
import { timelineFor } from '../payments/payment-service.mjs';

const RUNBOOKS = Object.freeze([
  { id: 'RUNBOOK-NETWORK-TIMEOUT', title: 'Ambiguous network timeout', keywords: ['timeout', 'unknown', 'pending', 'delay', 'delayed', 'network', 'resubmit'], guidance: 'Use the stored simulator reference to query status. Do not resubmit an instruction with an unknown outcome. Escalate unresolved ambiguity to operations.' },
  { id: 'RUNBOOK-SCREENING-REVIEW', title: 'Screening review', keywords: ['screening', 'compliance', 'review', 'analyst', 'hold'], guidance: 'Keep the payment on hold until an authorized compliance analyst records a reasoned disposition. Do not route while screening remains pending.' },
  { id: 'RUNBOOK-RECONCILIATION', title: 'Reconciliation review', keywords: ['reconciliation', 'reconcile', 'statement', 'match', 'journal'], guidance: 'Compare statement amount, currency, reference, and value date with posted journal evidence. A human must confirm a proposed match.' },
  { id: 'RUNBOOK-RETURN-REVERSAL', title: 'Return and reversal', keywords: ['return', 'returned', 'reversal', 'reverse'], guidance: 'Process a return only for a settled payment with a posted journal. Append a balanced reversal; preserve the original journal and record the return reason.' },
  { id: 'RUNBOOK-ROUTE-ADVISORY', title: 'Route recommendation', keywords: ['route', 'routing', 'fx', 'fee', 'fastest', 'cost'], guidance: 'Deterministic corridor policy defines route eligibility. Route recommendations are advisory; an operations user must select an eligible route.' },
]);

const STOP_WORDS = new Set(['the', 'and', 'for', 'why', 'what', 'when', 'where', 'how', 'is', 'are', 'was', 'were', 'can', 'could', 'would', 'should', 'payment', 'payments', 'please', 'tell', 'about', 'this', 'that', 'with', 'from', 'show', 'me', 'a', 'an', 'to', 'of', 'in', 'on']);
const EXPANSIONS = Object.freeze({ delayed: ['pending', 'timeout', 'unknown'], delay: ['pending', 'timeout', 'unknown'], timed: ['timeout', 'unknown'], stuck: ['pending', 'unknown'] });

function terms(value) {
  return String(value).toLowerCase().match(/[a-z0-9-]+/g)?.filter(token => token.length > 2 && !STOP_WORDS.has(token)) || [];
}

function visibleTo(payment, actor) {
  if (actor.role === 'operations') return true;
  if (actor.role === 'maker') return payment.createdBy === actor.id;
  if (actor.role === 'checker') return payment.approvalRequired === true || payment.approvalStatus === 'pending' || payment.approvalStatus === 'approved';
  if (actor.role === 'compliance') return payment.screeningStatus === 'review' || payment.screeningStatus === 'cleared_by_analyst' || payment.status === 'Screening review';
  return false;
}

function runbookMatches(query, payments) {
  const queryTerms = new Set(terms(query));
  const statuses = payments.flatMap(payment => terms(payment.status));
  const inferredTerms = new Set([...queryTerms, ...statuses]);
  return RUNBOOKS.filter(runbook => runbook.keywords.some(keyword => inferredTerms.has(keyword) || [...queryTerms].some(term => keyword.includes(term) || term.includes(keyword))));
}

export class OperationsCopilot {
  constructor(store = memoryStore) { this.store = store; }

  answer({ query, actor }) {
    if (typeof query !== 'string' || query.trim().length < 3 || query.trim().length > 1000) {
      throw ApiError.badRequest('Ask a question of 3–1,000 characters.', { field: 'query', minLength: 3, maxLength: 1000 });
    }
    const cleanQuery = query.trim();
    const authorizedPayments = this.store.listPayments().filter(payment => visibleTo(payment, actor));
    const explicitIds = [...new Set(cleanQuery.match(/CF-\d{4}-\d{5}/gi) || [])].map(id => id.toUpperCase());
    let matches;
    if (explicitIds.length) {
      matches = authorizedPayments.filter(payment => explicitIds.includes(payment.id.toUpperCase()));
    } else {
      const queryTerms = new Set(terms(cleanQuery));
      const expandedTerms = new Set([...queryTerms, ...[...queryTerms].flatMap(term => EXPANSIONS[term] || [])]);
      matches = authorizedPayments.map(payment => {
        const searchText = `${payment.id} ${payment.debtor} ${payment.creditor} ${payment.corridor} ${payment.status} ${payment.route} ${payment.networkInstruction?.networkStatus || ''} ${payment.networkInstruction?.reason || ''}`;
        const paymentTerms = new Set(terms(searchText));
        const score = [...expandedTerms].reduce((total, term) => total + (paymentTerms.has(term) ? 1 : 0), 0);
        return { payment, score };
      }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.payment.id.localeCompare(b.payment.id)).slice(0, 3).map(item => item.payment);
    }

    const facts = [];
    const citations = [];
    const inferences = [];
    for (const payment of matches) {
      const timeline = Array.isArray(payment.auditTrail) ? payment.auditTrail : timelineFor(payment);
      const latestEvent = timeline.at(-1);
      facts.push(`${payment.id} is ${payment.status} on corridor ${payment.corridor}.${latestEvent ? ` Latest recorded event: ${latestEvent.label} (${latestEvent.occurredAt}).` : ''}${payment.networkInstruction ? ` Network status: ${payment.networkInstruction.networkStatus}. Simulator reference: ${payment.networkInstruction.networkReference}. ${payment.networkInstruction.reason}` : ''}`);
      citations.push({ type: 'payment', id: payment.id, label: `Payment ${payment.id}` });
      if (latestEvent) citations.push({ type: 'timeline-event', id: latestEvent.id, label: latestEvent.label });
      if (payment.networkInstruction) citations.push({ type: 'simulator-reference', id: payment.networkInstruction.networkReference, label: 'Network simulator reference' });
      if (payment.status === 'Network pending' && payment.networkInstruction?.networkStatus === 'unknown') {
        inferences.push(`${payment.id} has an ambiguous dispatch outcome; query its simulator reference and do not resubmit it blindly.`);
      } else if (payment.status === 'Network pending') {
        inferences.push(`${payment.id} is awaiting a network or settlement update. The local records do not establish the external cause or final settlement time.`);
      }
    }

    const runbooks = runbookMatches(cleanQuery, matches);
    for (const runbook of runbooks) citations.push({ type: 'runbook', id: runbook.id, label: runbook.title });
    const authorizedExplicitLookupMiss = explicitIds.length > 0 && matches.length === 0;
    const answerParts = [
      ...(facts.length ? [`Facts from authorized payment records: ${facts.join(' ')}`] : []),
      ...(inferences.length ? [`Inference: ${inferences.join(' ')}`] : []),
      ...(runbooks.length ? [`Relevant local runbook guidance: ${runbooks.map(item => `${item.title}: ${item.guidance}`).join(' ')}`] : []),
    ];
    const answer = authorizedExplicitLookupMiss
      ? 'No authorized payment record matched that reference. The copilot does not disclose whether an inaccessible payment exists.'
      : answerParts.join('\n\n') || 'No matching authorized payment records or approved runbook guidance were found for this question.';
    return {
      answer,
      facts,
      inferences,
      runbooks: runbooks.map(({ id, title, guidance }) => ({ id, title, guidance })),
      citations,
      confidence: matches.length ? 0.88 : runbooks.length ? 0.74 : 0.2,
      provider: 'local-read-only-retrieval',
      modelVersion: 'operations-copilot-retrieval-v1.0.0',
      templateVersion: 'operations-copilot-answer-v1',
      readOnly: true,
    };
  }
}
