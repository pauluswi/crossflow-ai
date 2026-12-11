import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PaymentService } from '../payments/payment-service.mjs';
import { AnalyticsService } from '../analytics/analytics-service.mjs';
import { OperationsService } from '../operations/operations-service.mjs';
import { MockAiProvider } from '../ai/mock-ai-provider.mjs';
import { RoutingService } from '../routing/routing-service.mjs';
import { ReconciliationService } from '../operations/reconciliation-service.mjs';
import { SyntheticAnomalyScorer } from '../ai/synthetic-anomaly-scorer.mjs';
import { AiGateway } from '../ai/ai-gateway.mjs';
import { RouteAdvisor } from '../ai/route-advisor.mjs';
import { ReconciliationAdvisor } from '../ai/reconciliation-advisor.mjs';
import { OperationsCopilot } from '../ai/operations-copilot.mjs';
import { memoryStore } from '../store/memory-store.mjs';
import { ApiError, toErrorBody } from './api-error.mjs';
import { API_ERROR_CODES, CORRIDORS, PAYMENT_STATUSES } from '../contracts.mjs';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const publicRoot = resolve(projectRoot, 'public');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const SECURITY_HEADERS = Object.freeze({
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
});
const CONTENT_SECURITY_POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

const paymentService = new PaymentService();
const analyticsService = new AnalyticsService();
const operationsService = new OperationsService();
const aiProvider = new MockAiProvider();
const routingService = new RoutingService();
const reconciliationService = new ReconciliationService();
const riskScorer = new SyntheticAnomalyScorer();
const routeAdvisor = new RouteAdvisor();
const reconciliationAdvisor = new ReconciliationAdvisor();
const operationsCopilot = new OperationsCopilot();
const aiGateway = new AiGateway({ riskAssessmentProvider: riskScorer, insightsProvider: aiProvider, routeRecommendationProvider: routeAdvisor, reconciliationProvider: reconciliationAdvisor, copilotProvider: operationsCopilot });
const DEMO_ACTORS = Object.freeze({
  'USR-MAKER-01': { id: 'USR-MAKER-01', name: 'Aditya Rahman', role: 'maker' },
  'USR-CHECKER-01': { id: 'USR-CHECKER-01', name: 'Nadia Putri', role: 'checker' },
  'USR-COMPLIANCE-01': { id: 'USR-COMPLIANCE-01', name: 'Rina Kusuma', role: 'compliance' },
  'USR-OPS-01': { id: 'USR-OPS-01', name: 'Dimas Santoso', role: 'operations' },
});

function demoActor(request) {
  const actorId = request.headers['x-demo-actor'] || 'USR-MAKER-01';
  const actor = DEMO_ACTORS[actorId];
  if (!actor) throw new ApiError(403, API_ERROR_CODES.FORBIDDEN, 'The selected local demo actor is not recognized.');
  return actor;
}

function requireRole(actor, roles) {
  if (!roles.includes(actor.role)) {
    throw new ApiError(403, API_ERROR_CODES.FORBIDDEN, `This action requires the ${roles.join(' or ')} demo role.`, { currentRole: actor.role, requiredRoles: roles });
  }
}
function parsePositiveInteger(value, name, defaultValue) {
  if (value === null || value === '') return defaultValue;
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw ApiError.badRequest(`${name} must be a positive integer.`, { field: name });
  }
  return Number(value);
}

function validateDate(value, field) {
  if (!value) return '';
  const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`).getTime() : Number.NaN;
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw ApiError.badRequest(`${field} must be a valid date in YYYY-MM-DD format.`, { field });
  }
  return value;
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...SECURITY_HEADERS,
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32 * 1024) throw ApiError.badRequest('Request body exceeds the 32 KB limit.');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw ApiError.badRequest('Request body must contain valid JSON.');
  }
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function requireIdempotencyKey(request) {
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw ApiError.badRequest('A valid Idempotency-Key header is required (8–128 letters, digits, or . _ : - characters).', { field: 'Idempotency-Key' });
  }
  return key;
}

async function serveStatic(pathname, response) {
  const requestedPath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const target = resolve(publicRoot, requestedPath);
  const fromPublic = relative(publicRoot, target);
  if (fromPublic.startsWith('..') || resolve(target) === publicRoot) {
    throw new ApiError(403, API_ERROR_CODES.FORBIDDEN, 'The requested path is not available.');
  }

  try {
    const content = await readFile(target);
    response.writeHead(200, {
      'content-type': mimeTypes[extname(target)] || 'application/octet-stream',
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
      'content-security-policy': CONTENT_SECURITY_POLICY,
    });
    response.end(content);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      response.end('Not found');
      return;
    }
    throw error;
  }
}

async function routeApi(request, response, url) {
  if (url.pathname === '/api/health' && request.method === 'GET') {
    return sendJson(response, 200, { status: 'ok', mode: 'local-simulation' });
  }
  if (url.pathname === '/api/dashboard' && request.method === 'GET') {
    return sendJson(response, 200, analyticsService.dashboard());
  }
  if (url.pathname === '/api/operations/queues' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations']);
    return sendJson(response, 200, operationsService.queues());
  }
  if (url.pathname === '/api/operations/snapshot' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations']);
    return sendJson(response, 200, operationsService.operationalSnapshot());
  }
  if (url.pathname === '/api/operations/outbox' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations']);
    const events = memoryStore.listOutbox();
    return sendJson(response, 200, {
      mode: 'local-memory',
      deliveryConfigured: false,
      events,
      total: events.length,
      pending: events.filter(event => event.status === 'pending').length,
      delivered: events.filter(event => event.status === 'delivered').length,
      deadLetter: events.filter(event => event.status === 'dead-letter').length,
    });
  }
  if (url.pathname === '/api/ledger/journals' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations']);
    const journals = paymentService.ledgerService.listJournals();
    return sendJson(response, 200, { journals, total: journals.length });
  }
  if (url.pathname === '/api/reconciliation/statements' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations', 'compliance']);
    return sendJson(response, 200, reconciliationService.list());
  }
  if (url.pathname === '/api/reconciliation/suggestions' && request.method === 'GET') {
    const actor = demoActor(request);
    requireRole(actor, ['operations', 'compliance']);
    const statements = reconciliationService.list();
    return sendJson(response, 200, aiGateway.suggestReconciliation({ statements, actorId: actor.id, requestId: randomUUID() }));
  }
  if (url.pathname === '/api/reconciliation/statements' && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations', 'compliance']);
    const key = requireIdempotencyKey(request);
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, body });
    const result = memoryStore.executeIdempotently(`reconciliation.import:${key}`, fingerprint, () => reconciliationService.ingest(body));
    return sendJson(response, 201, result);
  }
  if (url.pathname === '/api/reconciliation/statements/generate' && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations', 'compliance']);
    const key = requireIdempotencyKey(request);
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, command: 'generate-statement', body });
    const result = memoryStore.executeIdempotently(`reconciliation.generate:${key}`, fingerprint, () => reconciliationService.generateFromJournals(actor.id));
    return sendJson(response, 201, result);
  }
  if (url.pathname === '/api/reconciliation/exceptions' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations', 'compliance']);
    const exceptions = reconciliationService.listExceptions();
    return sendJson(response, 200, { exceptions, total: exceptions.length, open: exceptions.filter(item => item.status === 'open').length, resolved: exceptions.filter(item => item.status === 'resolved').length });
  }
  const reconciliationExceptionMatch = url.pathname.match(/^\/api\/reconciliation\/exceptions\/([^/]+)\/(note|resolve)$/);
  if (reconciliationExceptionMatch && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations', 'compliance']);
    const key = requireIdempotencyKey(request);
    let exceptionId;
    try { exceptionId = decodeURIComponent(reconciliationExceptionMatch[1]); }
    catch { throw ApiError.badRequest('The reconciliation exception identifier is not valid URL encoding.', { field: 'exceptionId' }); }
    const command = reconciliationExceptionMatch[2];
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, exceptionId, command, body });
    const result = memoryStore.executeIdempotently(`reconciliation.exception.${command}:${key}`, fingerprint, () => command === 'note'
      ? reconciliationService.addExceptionNote(exceptionId, body, actor.id)
      : reconciliationService.resolveException(exceptionId, body.reason, actor.id));
    return sendJson(response, 200, result);
  }
  const reconciliationConfirmMatch = url.pathname.match(/^\/api\/reconciliation\/statements\/([^/]+)\/entries\/([^/]+)\/confirm$/);
  if (reconciliationConfirmMatch && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations', 'compliance']);
    const key = requireIdempotencyKey(request);
    let statementId;
    let entryId;
    try {
      statementId = decodeURIComponent(reconciliationConfirmMatch[1]);
      entryId = decodeURIComponent(reconciliationConfirmMatch[2]);
    } catch { throw ApiError.badRequest('A reconciliation identifier is not valid URL encoding.'); }
    const body = await readJsonBody(request);
    if (typeof body.journalId !== 'string' || !body.journalId) throw ApiError.badRequest('journalId is required.', { field: 'journalId' });
    const fingerprint = stableStringify({ actorId: actor.id, statementId, entryId, journalId: body.journalId });
    const result = memoryStore.executeIdempotently(`reconciliation.confirm:${key}`, fingerprint, () => reconciliationService.confirm(statementId, entryId, body.journalId, actor.id));
    return sendJson(response, 200, result);
  }
  const outboxAttemptMatch = url.pathname.match(/^\/api\/operations\/outbox\/([^/]+)\/attempt$/);
  if (outboxAttemptMatch && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations']);
    const key = requireIdempotencyKey(request);
    let eventId;
    try { eventId = decodeURIComponent(outboxAttemptMatch[1]); }
    catch { throw ApiError.badRequest('The outbox event identifier is not valid URL encoding.', { field: 'eventId' }); }
    const body = await readJsonBody(request);
    const allowedOutcomes = ['delivered', 'transient_failure', 'permanent_failure'];
    if (!allowedOutcomes.includes(body.outcome)) {
      throw ApiError.badRequest('Choose a supported simulated delivery outcome.', { field: 'outcome', allowedValues: allowedOutcomes });
    }
    const fingerprint = stableStringify({ actorId: actor.id, eventId, outcome: body.outcome });
    const result = memoryStore.executeIdempotently(`outbox.attempt:${key}`, fingerprint, () => {
      const existing = memoryStore.listOutbox().find(event => event.eventId === eventId);
      if (!existing) throw ApiError.notFound(`Outbox event ${eventId} was not found.`);
      if (existing.status !== 'pending') throw ApiError.conflict(API_ERROR_CODES.OUTBOX_EVENT_NOT_PENDING, 'This outbox event is no longer pending.', { status: existing.status });
      return memoryStore.attemptOutbox(eventId, body.outcome);
    });
    return sendJson(response, 200, result);
  }
  if (url.pathname === '/api/approvals/queue' && request.method === 'GET') {
    requireRole(demoActor(request), ['checker', 'operations']);
    return sendJson(response, 200, operationsService.approvalQueue());
  }
  if (url.pathname === '/api/compliance/reviews' && request.method === 'GET') {
    requireRole(demoActor(request), ['compliance', 'operations']);
    return sendJson(response, 200, operationsService.screeningQueue());
  }
  if (url.pathname === '/api/fx/quote' && request.method === 'GET') {
    const corridor = url.searchParams.get('corridor') || '';
    const amount = url.searchParams.get('amount') || '';
    return sendJson(response, 200, { quote: paymentService.quote(corridor, amount) });
  }
  if (url.pathname === '/api/payments' && request.method === 'GET') {
    const status = url.searchParams.get('status') || '';
    if (status && !PaymentService.isKnownStatus(status)) {
      throw ApiError.badRequest('The payment status filter is not recognized.', { field: 'status', allowedValues: PAYMENT_STATUSES });
    }
    const corridor = url.searchParams.get('corridor') || '';
    if (corridor && !PaymentService.isKnownCorridor(corridor)) {
      throw ApiError.badRequest('The corridor filter is not recognized.', { field: 'corridor', allowedValues: CORRIDORS });
    }
    const page = parsePositiveInteger(url.searchParams.get('page'), 'page', 1);
    const pageSize = parsePositiveInteger(url.searchParams.get('pageSize'), 'pageSize', 10);
    if (!PaymentService.isKnownPageSize(pageSize)) {
      throw ApiError.badRequest('The page size is not supported.', { field: 'pageSize', allowedValues: [5, 10, 25, 50] });
    }
    const from = validateDate(url.searchParams.get('from') || '', 'from');
    const to = validateDate(url.searchParams.get('to') || '', 'to');
    if (from && to && from > to) {
      throw ApiError.badRequest('The from date must be on or before the to date.', { fields: ['from', 'to'] });
    }
    return sendJson(response, 200, paymentService.list({
      query: url.searchParams.get('q') || '', status, corridor, from, to, page, pageSize,
    }));
  }
  if (url.pathname === '/api/payments' && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['maker']);
    const key = requireIdempotencyKey(request);
    const instruction = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, instruction });
    const result = memoryStore.executeIdempotently(`payment.create:${key}`, fingerprint, () => {
      const payment = paymentService.createDraft(instruction, actor.id);
      return { payment: paymentService.getById(payment.id), created: true };
    });
    return sendJson(response, 201, result);
  }
  const paymentDetailMatch = url.pathname.match(/^\/api\/payments\/([^/]+)$/);
  if (paymentDetailMatch && request.method === 'GET') {
    let paymentId;
    try {
      paymentId = decodeURIComponent(paymentDetailMatch[1]);
    } catch {
      throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' });
    }
    return sendJson(response, 200, paymentService.getById(paymentId));
  }
  const paymentRoutingMatch = url.pathname.match(/^\/api\/payments\/([^/]+)\/(routes|network-status)$/);
  if (paymentRoutingMatch && request.method === 'GET') {
    let paymentId;
    try { paymentId = decodeURIComponent(paymentRoutingMatch[1]); }
    catch { throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' }); }
    if (paymentRoutingMatch[2] === 'routes') return sendJson(response, 200, routingService.evaluate(paymentId));
    return sendJson(response, 200, paymentService.networkStatus(paymentId));
  }
  const routeAdviceMatch = url.pathname.match(/^\/api\/payments\/([^/]+)\/route-advice$/);
  if (routeAdviceMatch && request.method === 'GET') {
    const actor = demoActor(request);
    requireRole(actor, ['operations']);
    let paymentId;
    try { paymentId = decodeURIComponent(routeAdviceMatch[1]); }
    catch { throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' }); }
    const evaluation = routingService.evaluate(paymentId);
    return sendJson(response, 200, aiGateway.recommendRoute({ evaluation, objective: url.searchParams.get('objective') || 'balanced', actorId: actor.id, requestId: randomUUID() }));
  }
  const paymentCommandMatch = url.pathname.match(/^\/api\/payments\/([^/]+)\/(submit|quote)$/);
  if (paymentCommandMatch && request.method === 'POST') {
    const actor = demoActor(request);
    const key = requireIdempotencyKey(request);
    let paymentId;
    try {
      paymentId = decodeURIComponent(paymentCommandMatch[1]);
    } catch {
      throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' });
    }
    const command = paymentCommandMatch[2];
    if (command === 'submit' || command === 'quote') requireRole(actor, ['maker']);
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, command, paymentId, body });
    const result = memoryStore.executeIdempotently(`payment.${command}:${key}`, fingerprint, () => {
      if (command === 'submit') paymentService.submit(paymentId, actor.id);
      else paymentService.refreshQuote(paymentId, actor.id);
      return paymentService.getById(paymentId);
    });
    return sendJson(response, 200, result);
  }
  const paymentReturnMatch = url.pathname.match(/^\/api\/payments\/([^/]+)\/return$/);
  if (paymentReturnMatch && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations']);
    const key = requireIdempotencyKey(request);
    let paymentId;
    try { paymentId = decodeURIComponent(paymentReturnMatch[1]); }
    catch { throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' }); }
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, paymentId, command: 'return', body });
    const result = memoryStore.executeIdempotently(`payment.return:${key}`, fingerprint, () => paymentService.processReturn(paymentId, body, actor.id));
    return sendJson(response, 200, result);
  }
  const paymentDecisionMatch = url.pathname.match(/^\/api\/payments\/([^/]+)\/(approval|screening-disposition)$/);
  if (paymentDecisionMatch && request.method === 'POST') {
    const actor = demoActor(request);
    const command = paymentDecisionMatch[2];
    requireRole(actor, command === 'approval' ? ['checker'] : ['compliance']);
    const key = requireIdempotencyKey(request);
    let paymentId;
    try { paymentId = decodeURIComponent(paymentDecisionMatch[1]); }
    catch { throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' }); }
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, command, paymentId, body });
    const result = memoryStore.executeIdempotently(`payment.${command}:${key}`, fingerprint, () => {
      if (command === 'approval') paymentService.decideApproval(paymentId, body, actor.id);
      else paymentService.decideScreening(paymentId, body, actor.id);
      return paymentService.getById(paymentId);
    });
    return sendJson(response, 200, result);
  }
  const paymentExecutionMatch = url.pathname.match(/^\/api\/payments\/([^/]+)\/(route|dispatch)$/);
  if (paymentExecutionMatch && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations']);
    const key = requireIdempotencyKey(request);
    let paymentId;
    try { paymentId = decodeURIComponent(paymentExecutionMatch[1]); }
    catch { throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' }); }
    const command = paymentExecutionMatch[2];
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, command, paymentId, body });
    const result = memoryStore.executeIdempotently(`payment.${command}:${key}`, fingerprint, () => {
      if (command === 'route') routingService.select(paymentId, body, actor.id);
      else paymentService.dispatch(paymentId, body.scenarioKey, actor.id);
      return paymentService.getById(paymentId);
    });
    return sendJson(response, 200, result);
  }
  if (url.pathname === '/api/ai/insights' && request.method === 'GET') {
    const actor = demoActor(request);
    const result = aiGateway.listInsights({ actorId: actor.id, requestId: randomUUID() });
    return sendJson(response, 200, result.insights);
  }
  if (url.pathname === '/api/ai/risk-assessments' && request.method === 'GET') {
    const actor = demoActor(request);
    return sendJson(response, 200, aiGateway.runRiskAssessments({ actorId: actor.id, requestId: randomUUID() }));
  }
  if (url.pathname === '/api/ai/risk-assessments/refresh' && request.method === 'POST') {
    const actor = demoActor(request);
    requireRole(actor, ['operations', 'compliance']);
    const key = requireIdempotencyKey(request);
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, body });
    const result = memoryStore.executeIdempotently(`ai.risk-refresh:${key}`, fingerprint, () => aiGateway.runRiskAssessments({ actorId: actor.id, requestId: randomUUID(), refresh: true }));
    return sendJson(response, 200, result);
  }
  if (url.pathname === '/api/ai/audit' && request.method === 'GET') {
    requireRole(demoActor(request), ['operations', 'compliance']);
    const records = aiGateway.auditLog();
    return sendJson(response, 200, { records, total: records.length });
  }
  if (url.pathname === '/api/copilot/query' && request.method === 'POST') {
    const actor = demoActor(request);
    const key = requireIdempotencyKey(request);
    const body = await readJsonBody(request);
    const fingerprint = stableStringify({ actorId: actor.id, query: body.query });
    const result = memoryStore.executeIdempotently(`copilot.query:${key}`, fingerprint, () => aiGateway.askCopilot({ query: body.query, actor, requestId: randomUUID() }));
    return sendJson(response, 200, result);
  }
  if (url.pathname === '/api/demo/reset' && request.method === 'POST') {
    requireRole(demoActor(request), ['operations']);
    memoryStore.reset();
    return sendJson(response, 200, { ok: true, dashboard: analyticsService.dashboard() });
  }

  if (url.pathname.startsWith('/api/')) {
    const knownPath = ['/api/health', '/api/dashboard', '/api/operations/queues', '/api/operations/snapshot', '/api/operations/outbox', '/api/ledger/journals', '/api/reconciliation/statements', '/api/reconciliation/statements/generate', '/api/reconciliation/exceptions', '/api/reconciliation/suggestions', '/api/approvals/queue', '/api/compliance/reviews', '/api/payments', '/api/ai/insights', '/api/ai/risk-assessments', '/api/ai/risk-assessments/refresh', '/api/ai/audit', '/api/copilot/query', '/api/demo/reset'].includes(url.pathname)
      || url.pathname === '/api/fx/quote'
      || /^\/api\/operations\/outbox\/[^/]+\/attempt$/.test(url.pathname)
      || /^\/api\/reconciliation\/statements\/[^/]+\/entries\/[^/]+\/confirm$/.test(url.pathname)
      || /^\/api\/payments\/[^/]+\/return$/.test(url.pathname)
      || /^\/api\/reconciliation\/exceptions\/[^/]+\/(note|resolve)$/.test(url.pathname)
      || /^\/api\/payments\/[^/]+$/.test(url.pathname)
      || /^\/api\/payments\/[^/]+\/(submit|quote|approval|screening-disposition|routes|network-status|route-advice|route|dispatch)$/.test(url.pathname);
    if (knownPath) throw ApiError.methodNotAllowed();
    throw ApiError.notFound('The requested API endpoint was not found.');
  }
  return false;
}

export function createApp() {
  return async (request, response) => {
    const requestId = randomUUID();
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const handled = await routeApi(request, response, url);
        if (handled !== false) return;
        throw ApiError.notFound('The requested API endpoint was not found.');
      }
      if (request.method !== 'GET') throw ApiError.methodNotAllowed();
      await serveStatic(url.pathname, response);
    } catch (error) {
      const known = error instanceof ApiError;
      const status = known ? error.status : 500;
      if (!known) console.error(`[${requestId}]`, error);
      if (request.url?.startsWith('/api/')) {
        sendJson(response, status, toErrorBody(error, requestId));
      } else {
        response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS, 'content-security-policy': CONTENT_SECURITY_POLICY });
        response.end(known ? error.message : 'Internal server error');
      }
    }
  };
}
