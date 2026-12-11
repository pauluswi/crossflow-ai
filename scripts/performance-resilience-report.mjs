import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
import { createApp } from '../src/http/app.mjs';
import { memoryStore } from '../src/store/memory-store.mjs';
import { createSeedPayments } from '../src/data/seed-data.mjs';

const requestedSamples = Number(process.env.PERF_SAMPLES || 60);
const SAMPLE_COUNT = Number.isSafeInteger(requestedSamples) && requestedSamples >= 10 && requestedSamples <= 10_000 ? requestedSamples : 60;
const WARMUP_COUNT = 5;
const app = createApp();

async function invoke(path, { method = 'GET', actor = 'USR-OPS-01', key, body, rawBody } = {}) {
  const headers = { 'x-demo-actor': actor };
  if (key) headers['idempotency-key'] = key;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const serializedBody = rawBody ?? (body === undefined ? '' : JSON.stringify(body));
  const chunks = serializedBody ? [Buffer.from(serializedBody)] : [];
  const request = { url: path, method, headers, async *[Symbol.asyncIterator]() { yield* chunks; } };
  const response = { status: 0, headers: {}, body: '', writeHead(status, values) { this.status = status; this.headers = values; }, end(value = '') { this.body = String(value); } };
  await app(request, response);
  let payload;
  try { payload = JSON.parse(response.body); } catch { payload = response.body; }
  return { status: response.status, headers: response.headers, payload };
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}

function summarize(samples) {
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return {
    samples: samples.length,
    meanMs: Number(mean.toFixed(3)),
    p50Ms: Number(percentile(samples, 0.50).toFixed(3)),
    p95Ms: Number(percentile(samples, 0.95).toFixed(3)),
    p99Ms: Number(percentile(samples, 0.99).toFixed(3)),
    maxMs: Number(Math.max(...samples).toFixed(3)),
    sequentialHandlerRequestsPerSecond: Number((1000 / mean).toFixed(1)),
  };
}

function resilienceCase(name, passed, detail) { return { name, passed, detail }; }

memoryStore.reset();
const benchmarkCases = [
  { name: 'health', path: '/api/health' },
  { name: 'dashboard', path: '/api/dashboard' },
  { name: 'payments-page-size-50', path: '/api/payments?page=1&pageSize=50' },
  { name: 'risk-assessments', path: '/api/ai/risk-assessments' },
  { name: 'reconciliation-suggestions', path: '/api/reconciliation/suggestions' },
  { name: 'read-only-copilot', path: '/api/copilot/query', method: 'POST', keyPrefix: 'perf-copilot', body: { query: 'Why is payment CF-2026-00839 delayed?' } },
];

const startedMemory = process.memoryUsage();
const performanceResults = [];
for (const benchmark of benchmarkCases) {
  for (let index = 0; index < WARMUP_COUNT; index += 1) {
    await invoke(benchmark.path, { method: benchmark.method, body: benchmark.body, actor: 'USR-OPS-01', key: benchmark.keyPrefix ? `${benchmark.keyPrefix}-warmup-${index}` : undefined });
  }
  const durations = [];
  const statuses = [];
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const start = performance.now();
    const response = await invoke(benchmark.path, { method: benchmark.method, body: benchmark.body, actor: 'USR-OPS-01', key: benchmark.keyPrefix ? `${benchmark.keyPrefix}-sample-${index}` : undefined });
    durations.push(performance.now() - start);
    statuses.push(response.status);
  }
  performanceResults.push({ name: benchmark.name, allResponsesSuccessful: statuses.every(status => status >= 200 && status < 300), statusCodes: [...new Set(statuses)].sort(), ...summarize(durations) });
}

const concurrentDurations = [];
for (let round = 0; round < 10; round += 1) {
  const requests = Array.from({ length: 10 }, async () => {
    const start = performance.now();
    const response = await invoke('/api/health');
    return { duration: performance.now() - start, status: response.status };
  });
  const results = await Promise.all(requests);
  concurrentDurations.push(...results.map(item => item.duration));
}

const resilienceResults = [];
const malformedJson = await invoke('/api/copilot/query', { method: 'POST', key: 'resilience-malformed-01', rawBody: '{' });
resilienceResults.push(resilienceCase('malformed JSON is rejected with a client error', malformedJson.status === 400 && malformedJson.payload?.error?.code === 'bad_request', { status: malformedJson.status, code: malformedJson.payload?.error?.code }));

const oversized = await invoke('/api/copilot/query', { method: 'POST', key: 'resilience-oversize-01', rawBody: JSON.stringify({ query: 'x'.repeat(40_000) }) });
resilienceResults.push(resilienceCase('oversized JSON is rejected at the request boundary', oversized.status === 400, { status: oversized.status, message: oversized.payload?.error?.message }));

const missingKey = await invoke('/api/ai/risk-assessments/refresh', { method: 'POST', body: {}, actor: 'USR-OPS-01' });
resilienceResults.push(resilienceCase('state-changing refresh rejects missing idempotency key', missingKey.status === 400, { status: missingKey.status, code: missingKey.payload?.error?.code }));

let operationCount = 0;
const firstIdempotentResponse = memoryStore.executeIdempotently('resilience-idempotency-01', 'same-request', () => ({ operation: ++operationCount }));
const replayedResponse = memoryStore.executeIdempotently('resilience-idempotency-01', 'same-request', () => ({ operation: ++operationCount }));
resilienceResults.push(resilienceCase('idempotent command replay returns the original result once', operationCount === 1 && firstIdempotentResponse.operation === replayedResponse.operation, { operationCount, first: firstIdempotentResponse.operation, replay: replayedResponse.operation }));

memoryStore.enqueueOutbox({ eventId: 'RESILIENCE-OUTBOX-01', eventType: 'security.resilience-probe', eventVersion: 1, aggregateId: 'PROBE' });
let outboxRecord;
for (let index = 0; index < 3; index += 1) outboxRecord = memoryStore.attemptOutbox('RESILIENCE-OUTBOX-01', 'transient_failure');
resilienceResults.push(resilienceCase('repeated transient outbox failures move to dead letter', outboxRecord.status === 'dead-letter' && outboxRecord.attempts === 3, { status: outboxRecord.status, attempts: outboxRecord.attempts }));

const beforeReset = memoryStore.listPayments().length;
memoryStore.reset();
const afterReset = memoryStore.listPayments().length;
resilienceResults.push(resilienceCase('memory reset restores the seeded payment set', beforeReset >= createSeedPayments().length && afterReset === createSeedPayments().length, { beforeReset, afterReset, expectedSeedCount: createSeedPayments().length }));

const endedMemory = process.memoryUsage();
const passed = resilienceResults.filter(item => item.passed).length;
const report = {
  title: 'CrossFlow AI Performance and Resilience Report',
  generatedAt: new Date().toISOString(),
  environment: { node: process.version, platform: process.platform, architecture: process.arch, cpuCount: cpus().length, sampleCount: SAMPLE_COUNT, warmupCount: WARMUP_COUNT },
  methodology: {
    measurement: 'In-process invocation of the HTTP application handler using mock request/response objects; socket, TLS, ingress, and Kubernetes overhead are excluded.',
    sequentialLatency: `Each endpoint was warmed up ${WARMUP_COUNT} times and measured for ${SAMPLE_COUNT} sequential calls. Percentiles use nearest-rank selection.`,
    concurrency: 'Ten rounds of ten simultaneous in-process health requests measure handler scheduling only; this is not a network load test.',
    limitations: ['Single local process and synthetic seed data.', 'No external broker, database, network, ingress, or multi-pod failure was exercised.', 'Numbers are a local baseline, not an SLA or production capacity claim.'],
  },
  performance: { endpoints: performanceResults, concurrentHealth: summarize(concurrentDurations), memory: { rssBeforeBytes: startedMemory.rss, rssAfterBytes: endedMemory.rss, heapUsedBeforeBytes: startedMemory.heapUsed, heapUsedAfterBytes: endedMemory.heapUsed } },
  resilience: { passed, total: resilienceResults.length, passRate: Number((passed / resilienceResults.length).toFixed(3)), cases: resilienceResults },
};

const markdown = [
  '# CrossFlow AI Performance and Resilience Report',
  '',
  `Generated: ${report.generatedAt}`,
  '',
  '## Environment and method',
  '',
  `- Runtime: ${report.environment.node} · ${report.environment.platform}/${report.environment.architecture}`,
  `- Samples: ${SAMPLE_COUNT} per endpoint after ${WARMUP_COUNT} warmups; nearest-rank p50/p95/p99.`,
  `- Measurement: ${report.methodology.measurement}`,
  `- Concurrency probe: ${report.methodology.concurrency}`,
  '',
  'These measurements are local handler baselines. They are not socket-level throughput, Kubernetes load tests, or production capacity claims.',
  '',
  '## Endpoint performance',
  '',
  '| Endpoint | Samples | Mean ms | p50 ms | p95 ms | p99 ms | Max ms | Handler req/s* | Status |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---|',
  ...performanceResults.map(item => `| ${item.name} | ${item.samples} | ${item.meanMs} | ${item.p50Ms} | ${item.p95Ms} | ${item.p99Ms} | ${item.maxMs} | ${item.sequentialHandlerRequestsPerSecond} | ${item.statusCodes.join(', ')} |`),
  '',
  `*The sequential handler requests/second value is the reciprocal of mean in-process latency; it is not server throughput. Concurrent health probe: p50 ${report.performance.concurrentHealth.p50Ms} ms, p95 ${report.performance.concurrentHealth.p95Ms} ms, max ${report.performance.concurrentHealth.maxMs} ms over ${report.performance.concurrentHealth.samples} calls.`,
  '',
  '## Memory snapshot',
  '',
  `- RSS: ${report.performance.memory.rssBeforeBytes} → ${report.performance.memory.rssAfterBytes} bytes.`,
  `- Heap used: ${report.performance.memory.heapUsedBeforeBytes} → ${report.performance.memory.heapUsedAfterBytes} bytes.`,
  '',
  '## Resilience checks',
  '',
  `Passed: ${passed}/${resilienceResults.length} (${Math.round(report.resilience.passRate * 100)}%).`,
  '',
  '| Check | Result | Evidence |',
  '|---|---|---|',
  ...resilienceResults.map(item => `| ${item.name} | ${item.passed ? 'PASS' : 'FAIL'} | ${JSON.stringify(item.detail)} |`),
  '',
  '## Scope limits',
  '',
  ...report.methodology.limitations.map(item => `- ${item}`),
  '',
].join('\n');

await writeFile(new URL('../docs/PERFORMANCE_RESILIENCE_REPORT.md', import.meta.url), markdown);
console.log(JSON.stringify(report, null, 2));
if (performanceResults.some(item => !item.allResponsesSuccessful) || passed !== resilienceResults.length) process.exitCode = 1;
