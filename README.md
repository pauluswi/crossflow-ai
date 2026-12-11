# CrossFlow AI

[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)
![Mode: local simulation](https://img.shields.io/badge/mode-local%20simulation-blue)
![Data: synthetic](https://img.shields.io/badge/data-synthetic-lightgrey)

## Introduction

CrossFlow AI is a portfolio project that demonstrates how an institutional cross-border payment can be initiated, reviewed, routed, and tracked through simulated settlement and reconciliation. Its initial corridors model Indonesia ↔ Europe (IDR/EUR) and Indonesia ↔ Singapore (IDR/SGD), including reverse directions.

The project emphasizes a clear operations experience, deterministic payment rules, and explainable AI decision support. Its dashboard, payment workbench, and AI insights use synthetic seeded data and local mocks. AI recommendations are advisory; they do not approve or execute payments. This is a local simulation only: it does not move funds or connect to payment networks.

## Screenshots

![CrossFlow AI operations dashboard](docs/screenshots/overview.png)

See the [Payments workbench](docs/screenshots/payments.png) and [AI insights](docs/screenshots/ai-insights.png) screenshots in the portfolio overview.

## Run locally

Requirements: Node.js 20 or newer. No package installation or external services are needed.

```sh
./demo.sh
```

The launcher starts the server, waits until it is ready, opens <http://127.0.0.1:4173> when a browser launcher is available, and shuts down cleanly on Ctrl+C. Use `./demo.sh --no-open` to keep it in the terminal without opening a browser. Set `PORT` to choose another local port. The application stores demo payment data in process memory; restart the server to restore the seed data. `npm start` remains available as a direct server command.

## Current slice

- Responsive operations navigation shell and local simulation environment label.
- Analytics overview with KPIs, corridor mix, payment volume visualization, operational queues, and recent payments.
- Payment workbench with text, corridor, status, and date filters; pagination; empty/error states; and reset-to-seed action.
- Payment detail pages with parties, amount, lifecycle timeline, deterministic route context, and synthetic message references.
- Guided payment initiation for both corridors and reverse directions, including decimal-safe mock fees/FX, saved drafts, and idempotent submission.
- Maker-checker approval and compliance review queues with local role checks, recorded decisions, and audit timeline entries.
- Deterministic route comparison and selection followed by scenario-driven network simulation, pacs.008 example XML, and simulator references.
- Local in-memory outbox records for network dispatch events, visible to the operations role at `GET /api/operations/outbox`.
- Balanced, immutable settlement journals for newly simulated settled payments, available to operations at `GET /api/ledger/journals`.
- Operations return processing for settled payments, appending a balanced reversal journal while preserving the original posting.
- Synthetic statement ingestion, deterministic matching proposals, and analyst-confirmed reconciliation decisions.
- Reconciliation exception queue with assignment, investigation notes, and reasoned resolution.
- Network scenarios include settled, accepted, pending, timeout, rejected, and returned outcomes; a timeout creates an investigation case and is never retried automatically.
- AI Insights page with deterministic advisory examples and confidence/version labels.
- Versioned synthetic anomaly assessments with signal contributions, feature references, and advisory-only risk scores.
- Read-only operations copilot with role-filtered payment retrieval, approved runbook guidance, and visible citations.
- Live operational dashboard queues with outbox, reconciliation exception, and ledger activity views for operations users.
- Showcase navigation links only to implemented workbenches. Administration settings are intentionally omitted from this local demo.
- Local JSON endpoints: `/api/health`, `/api/dashboard`, paginated/filterable `/api/payments`, `/api/payments/{id}`, `GET /api/fx/quote`, idempotent payment commands, `POST /api/payments/{id}/return`, `/api/payments/{id}/route-advice`, `/api/approvals/queue`, `/api/compliance/reviews`, `/api/operations/queues`, `/api/operations/snapshot`, `/api/operations/outbox`, `/api/ledger/journals`, `/api/reconciliation/statements`, `/api/reconciliation/exceptions`, `/api/reconciliation/suggestions`, `/api/copilot/query`, `/api/ai/insights`, `/api/ai/risk-assessments`, `/api/ai/audit`, and `POST /api/demo/reset`.

The outbox relay is a local workflow demonstration only: records live in process memory, reset with the demo, and are not published to Kafka or another broker. Operations users can inspect `GET /api/operations/outbox` and manually simulate an attempt with `POST /api/operations/outbox/{eventId}/attempt` using `{"outcome":"delivered"}`, `{"outcome":"transient_failure"}`, or `{"outcome":"permanent_failure"}`. Transient failures remain pending for retry and move to `dead-letter` after three attempts; permanent failures move there immediately. This does not run a background worker or implement production broker delivery.

Settlement journals are created only for newly simulated successful settlement outcomes. Each journal balances debit and credit entries independently per currency using integer minor units and is idempotent by payment and journal type. Statement imports, match decisions, reversals, and journals remain in memory; journal history for pre-seeded payments is not generated.

Operations or compliance demo users can import statement-shaped JSON with `POST /api/reconciliation/statements`, or generate a local statement from posted journals with `POST /api/reconciliation/statements/generate`. `GET /api/reconciliation/statements` returns deterministic match candidates. Confirm a candidate with `POST /api/reconciliation/statements/{statementId}/entries/{entryId}/confirm` and its `journalId`; the decision records the actor and timestamp. Imports accept positive credit entries in IDR, EUR, or SGD with currency-appropriate precision.

The reconciliation exception workbench lists unmatched statement entries and posted journals. `GET /api/reconciliation/exceptions` returns the queue; operations or compliance users can append a note and optional assignment at `POST /api/reconciliation/exceptions/{exceptionId}/note`, or close an investigated exception with a reason at `/resolve`. Closing an exception records the investigation outcome only; it does not alter a journal or mark a statement match as confirmed.

Payment operations can return a newly settled payment from its detail page or with `POST /api/payments/{id}/return` and a 5–500 character reason. Processing appends a new reversal journal whose entries mirror the original settlement journal with debit and credit sides swapped; the original journal is retained. Seeded settled examples cannot be returned because they do not have posted journals.

The first Milestone 4 anomaly scorer is deterministic and rule-based, not a trained model. `GET /api/ai/risk-assessments` computes synthetic amount, sender-frequency, and screening-review signals with feature and model version metadata. `POST /api/ai/risk-assessments/refresh` recomputes and records assessments in memory. Scores are advisory and do not alter payment status, route, or approval decisions.

An AI Gateway facade routes anomaly assessments and advisory insight requests to local providers and records model audit metadata for each result. Operations and compliance demo users can inspect the most recent audit records with `GET /api/ai/audit`; the in-memory log retains up to 1,000 records and resets with the demo. Audit rows include request/actor, use case, provider/model/version, feature or template schema, input references, output, confidence, and timestamp.

The route adviser uses `GET /api/payments/{id}/route-advice?objective=balanced` with `balanced`, `lowest_cost`, `fastest`, or `lowest_fx`. Its weighted heuristic ranks only routes already marked eligible by deterministic corridor policy. The route comparison page explains the recommendation and trade-offs; operations must still select the route. Advice and its model metadata are added to the AI audit log.

The reconciliation advisor exposes `GET /api/reconciliation/suggestions`. It ranks existing exact amount/currency candidates using payment-reference and value-date evidence, and returns confidence plus reasons. It does not create a match or change reconciliation state; an analyst must confirm through the statement-entry confirmation endpoint. Suggestions are versioned and recorded in the AI audit log.

The operations copilot accepts `POST /api/copilot/query` with a question and selected demo actor. It retrieves only payment records visible to that role and approved local runbook snippets; responses separate retrieved facts from inference and cite payment IDs, timeline events, simulator references, and runbook IDs. It has no payment write tools, does not call an external model, and records its output and citations through the AI Gateway audit log.

Run the dependency-free synthetic AI evaluation suite with `npm run evaluate:ai`. It reports JSON cases for anomaly signals, route eligibility/objective ranking, reconciliation suggestion ordering, copilot source grounding and role filtering, and AI audit metadata. The runner exits nonzero if a case fails. It evaluates deterministic local components only; it does not call an external model or measure production model quality.

Run `npm test` for dependency-free API workflow coverage of the showcased payment lifecycle, authorization controls, ambiguous timeouts, and idempotency behavior.

Run `npm run security:check` for the dependency-free HTTP security checks. See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) for current controls, residual risks, and requirements before any production use.

Run `npm run report:perf` to measure local handler latency and resilience cases and regenerate [docs/PERFORMANCE_RESILIENCE_REPORT.md](docs/PERFORMANCE_RESILIENCE_REPORT.md). Measurements use in-process handler calls and do not represent network, Kubernetes, or production throughput.

## Container and Kubernetes demo

Build and load the local image into your Kubernetes runtime, then install the Helm chart:

```sh
docker build -t crossflow-ai:0.1.0 .
# For a kind cluster, import the locally built image:
kind load docker-image crossflow-ai:0.1.0
helm upgrade --install crossflow-ai ./helm/crossflow-ai --set image.repository=crossflow-ai --set image.tag=0.1.0
kubectl port-forward service/crossflow-ai 4173:80
```

Open <http://127.0.0.1:4173>. The chart uses one pod, a ClusterIP service, health probes, a non-root user, and a read-only container filesystem. It rejects `replicaCount` values other than 1 because all demo records are in process memory; restarting or replacing the pod resets them. Ingress is disabled by default. The demo role selector and `X-Demo-Actor` header are not authentication: keep this deployment inside a trusted local environment and do not expose it to the public internet. This chart is a portfolio demonstration, not a production financial deployment.

## Project structure

```text
src/
├── ai/            # Local advisory provider interface and deterministic mock
├── analytics/     # Dashboard read model
├── compliance/    # Deterministic local screening mock
├── data/          # Repeatable synthetic seed fixtures
├── fx/            # Decimal-safe simulated quotes, fees, and corridor validation
├── http/          # HTTP app, routing, and standard API error response
├── operations/    # Operational queues and case-facing services
├── network/       # Deterministic network outcomes and representative pacs.008 XML
├── payments/      # Payment query and domain-facing service
├── routing/       # Eligible route ranking and manual override rules
└── store/         # In-memory application state and reset lifecycle
public/            # Browser UI assets
server.mjs         # Local process entry point
```

Shared payment statuses, corridor values, and JSDoc data shapes are declared in `src/contracts.mjs`. API errors use the envelope `{ "error": { "code", "message", "requestId" } }`; validation errors may also include `details`.

The profile menu switches among synthetic maker, checker, compliance analyst, and operations roles. The backend enforces those demo roles and maker-checker separation for the showcased actions. This role selector is for workflow demonstration; it is not authentication or production security.

## Architecture and requirements

See [docs/ARCHITECTURE_CURRENT.md](docs/ARCHITECTURE_CURRENT.md), [docs/arc42.md](docs/arc42.md), [docs/REQUIREMENT.md](docs/REQUIREMENT.md), [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md), [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md), and [docs/PORTFOLIO_OVERVIEW.md](docs/PORTFOLIO_OVERVIEW.md). AI examples are mock recommendations; they do not change payment state. All content is synthetic.
