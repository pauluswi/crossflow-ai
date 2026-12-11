import { createApp } from '../src/http/app.mjs';

const app = createApp();
const checks = [];
function record(name, passed, evidence) { checks.push({ name, passed, evidence }); }

async function request(path, { method = 'GET', actor, key, body, rawBody } = {}) {
  const requestHeaders = {};
  const responseState = { status: 0, headers: {}, body: '' };
  if (actor) requestHeaders['x-demo-actor'] = actor;
  if (key) requestHeaders['idempotency-key'] = key;
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  const serializedBody = rawBody ?? (body === undefined ? '' : JSON.stringify(body));
  const chunks = serializedBody ? [Buffer.from(serializedBody)] : [];
  const mockRequest = {
    url: path,
    method,
    headers: requestHeaders,
    async *[Symbol.asyncIterator]() { yield* chunks; },
  };
  const mockResponse = {
    writeHead(status, headers) { responseState.status = status; responseState.headers = headers; },
    end(payload = '') { responseState.body = String(payload); },
  };
  await app(mockRequest, mockResponse);
  let payload;
  try { payload = JSON.parse(responseState.body); } catch { payload = responseState.body; }
  return { status: responseState.status, headers: new Headers(responseState.headers), payload };
}

const health = await request('/api/health');
  record('API responses include anti-sniff and no-referrer headers', health.status === 200 && health.headers.get('x-content-type-options') === 'nosniff' && health.headers.get('referrer-policy') === 'no-referrer', { status: health.status, nosniff: health.headers.get('x-content-type-options'), referrerPolicy: health.headers.get('referrer-policy') });

const home = await request('/');
record('HTML response uses a restrictive content security policy', home.status === 200 && home.headers.get('content-security-policy')?.includes("default-src 'self'") && home.headers.get('x-frame-options') === 'DENY', { status: home.status, contentSecurityPolicy: home.headers.get('content-security-policy') });

const makerOpsSnapshot = await request('/api/operations/snapshot', { actor: 'USR-MAKER-01' });
  record('maker cannot read operations snapshot', makerOpsSnapshot.status === 403, makerOpsSnapshot.status);

const makerApprovalQueue = await request('/api/approvals/queue', { actor: 'USR-MAKER-01' });
  record('maker cannot read checker approval queue', makerApprovalQueue.status === 403, makerApprovalQueue.status);

const makerOutbox = await request('/api/operations/outbox', { actor: 'USR-MAKER-01' });
  record('maker cannot read operations outbox', makerOutbox.status === 403, makerOutbox.status);

const makerAudit = await request('/api/ai/audit', { actor: 'USR-MAKER-01' });
  record('maker cannot read restricted model audit log', makerAudit.status === 403, makerAudit.status);

const makerRiskRefresh = await request('/api/ai/risk-assessments/refresh', { method: 'POST', actor: 'USR-MAKER-01', key: 'security-risk-refresh-01', body: {} });
  record('maker cannot trigger risk assessment refresh', makerRiskRefresh.status === 403, makerRiskRefresh.status);

const makerReset = await request('/api/demo/reset', { method: 'POST', actor: 'USR-MAKER-01' });
  record('maker cannot reset shared demo state', makerReset.status === 403, makerReset.status);

const unknownActor = await request('/api/operations/snapshot', { actor: 'USR-UNKNOWN-99' });
  record('unknown actor is rejected on protected operations API', unknownActor.status === 403 && Boolean(unknownActor.payload?.error?.requestId), { status: unknownActor.status, requestId: unknownActor.payload?.error?.requestId });

const complianceQueue = await request('/api/compliance/reviews', { actor: 'USR-COMPLIANCE-01' });
  record('compliance role can read screening review queue', complianceQueue.status === 200 && Array.isArray(complianceQueue.payload), complianceQueue.status);

const operationsSnapshot = await request('/api/operations/snapshot', { actor: 'USR-OPS-01' });
  record('operations role can read operations snapshot', operationsSnapshot.status === 200 && Array.isArray(operationsSnapshot.payload?.queues), operationsSnapshot.status);

const scopedCopilot = await request('/api/copilot/query', { method: 'POST', actor: 'USR-MAKER-01', key: 'security-copilot-query-01', body: { query: 'Show payment CF-2026-00841' } });
  record('copilot does not disclose a payment outside maker scope', scopedCopilot.status === 200 && scopedCopilot.payload.answer.includes('No authorized payment record') && !scopedCopilot.payload.citations.some(item => item.id === 'CF-2026-00841'), scopedCopilot.payload.answer);

const invalidQuote = await request('/api/fx/quote?corridor=UNKNOWN&amount=1');
  record('invalid corridor input is rejected', invalidQuote.status === 400, invalidQuote.status);

const oversizedCopilotBody = await request('/api/copilot/query', { method: 'POST', actor: 'USR-OPS-01', key: 'security-copilot-large-01', rawBody: JSON.stringify({ query: 'x'.repeat(40_000) }) });
  record('oversized JSON request is rejected', oversizedCopilotBody.status === 400, oversizedCopilotBody.status);

const pathTraversal = await request('/%2e%2e%2fserver.mjs');
  record('static file traversal is blocked', pathTraversal.status === 403 || pathTraversal.status === 404, pathTraversal.status);
const passed = checks.filter(item => item.passed).length;
console.log(JSON.stringify({
  suite: 'CrossFlow AI security checks',
  summary: { passed, total: checks.length, passRate: Number((passed / checks.length).toFixed(3)) },
  checks,
}, null, 2));
if (passed !== checks.length) process.exitCode = 1;
