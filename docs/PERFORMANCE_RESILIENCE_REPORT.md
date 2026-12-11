# CrossFlow AI Performance and Resilience Report

Generated: 2026-12-11T02:14:09.501Z

## Environment and method

- Runtime: v24.22.1 · darwin/arm64
- Samples: 60 per endpoint after 5 warmups; nearest-rank p50/p95/p99.
- Measurement: In-process invocation of the HTTP application handler using mock request/response objects; socket, TLS, ingress, and Kubernetes overhead are excluded.
- Concurrency probe: Ten rounds of ten simultaneous in-process health requests measure handler scheduling only; this is not a network load test.

These measurements are local handler baselines. They are not socket-level throughput, Kubernetes load tests, or production capacity claims.

## Endpoint performance

| Endpoint | Samples | Mean ms | p50 ms | p95 ms | p99 ms | Max ms | Handler req/s* | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| health | 60 | 0.003 | 0.002 | 0.007 | 0.015 | 0.015 | 296179.3 | 200 |
| dashboard | 60 | 0.05 | 0.042 | 0.063 | 0.33 | 0.33 | 20189.9 | 200 |
| payments-page-size-50 | 60 | 0.034 | 0.032 | 0.042 | 0.083 | 0.083 | 29522.7 | 200 |
| risk-assessments | 60 | 0.109 | 0.101 | 0.153 | 0.278 | 0.278 | 9175.3 | 200 |
| reconciliation-suggestions | 60 | 0.007 | 0.004 | 0.01 | 0.161 | 0.161 | 136157.2 | 200 |
| read-only-copilot | 60 | 0.053 | 0.042 | 0.075 | 0.236 | 0.236 | 18956.4 | 200 |

*The sequential handler requests/second value is the reciprocal of mean in-process latency; it is not server throughput. Concurrent health probe: p50 0.01 ms, p95 0.022 ms, max 0.029 ms over 100 calls.

## Memory snapshot

- RSS: 54542336 → 61800448 bytes.
- Heap used: 5982808 → 8579912 bytes.

## Resilience checks

Passed: 6/6 (100%).

| Check | Result | Evidence |
|---|---|---|
| malformed JSON is rejected with a client error | PASS | {"status":400,"code":"bad_request"} |
| oversized JSON is rejected at the request boundary | PASS | {"status":400,"message":"Request body exceeds the 32 KB limit."} |
| state-changing refresh rejects missing idempotency key | PASS | {"status":400,"code":"bad_request"} |
| idempotent command replay returns the original result once | PASS | {"operationCount":1,"first":1,"replay":1} |
| repeated transient outbox failures move to dead letter | PASS | {"status":"dead-letter","attempts":3} |
| memory reset restores the seeded payment set | PASS | {"beforeReset":8,"afterReset":8,"expectedSeedCount":8} |

## Scope limits

- Single local process and synthetic seed data.
- No external broker, database, network, ingress, or multi-pod failure was exercised.
- Numbers are a local baseline, not an SLA or production capacity claim.
