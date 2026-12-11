# CrossFlow AI

[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)
![Mode: local simulation](https://img.shields.io/badge/mode-local%20simulation-blue)
![Data: synthetic](https://img.shields.io/badge/data-synthetic-lightgrey)

## Introduction

CrossFlow AI is a portfolio project that demonstrates how an institutional cross-border payment can be initiated, reviewed, routed, and tracked through simulated settlement and reconciliation. Its initial corridors model Indonesia ↔ Europe (IDR/EUR) and Indonesia ↔ Singapore (IDR/SGD), including reverse directions.

The project emphasizes a clear operations experience, deterministic payment rules, and explainable AI decision support. Its dashboard, payment workbench, and AI insights use synthetic seeded data and local mocks. AI recommendations are advisory; they do not approve or execute payments. This is a local simulation only: it does not move funds or connect to payment networks.

## Business objective and benefits

**Objective:** Demonstrate how a financial institution could coordinate cross-border payment operations in one traceable workflow—from initiation and human review through routing, simulated settlement, reconciliation, and returns—while keeping financial controls and decisions with authorized people.

**Benefits demonstrated by the showcase:**

- **Operational visibility:** bring payment status, approval and screening queues, settlement records, exceptions, and outbox events into a shared operations view.
- **Controlled processing:** apply maker-checker separation, compliance dispositions, deterministic route eligibility, idempotent commands, and explicit human confirmation for reconciliation.
- **More explainable decisions:** show route cost, time, and FX trade-offs; surface anomaly signals; and rank reconciliation candidates with evidence that an operator can review.
- **Faster investigation workflows:** give operations staff timeout references, investigation cases, exception notes, role-filtered copilot answers, and source citations in the same workflow.
- **Stronger financial traceability:** preserve balanced settlement journals and append reversals for returns, with actors and reasons recorded in payment and AI audit histories.

These are intended business benefits illustrated with synthetic data and deterministic local providers; the showcase does not measure or claim real-world cost, speed, or risk improvements.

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

## AI capabilities

The showcase demonstrates explainable, human-supervised AI patterns around payment operations. All capabilities use deterministic local rules, templates, or seeded mock insights; there are no trained models, external AI calls, or live data.

- **Anomaly assessments:** versioned rules score synthetic amount, sender-frequency, and screening-review signals. The UI shows signal contributions, rationale, confidence, and model/feature versions. `GET /api/ai/risk-assessments` computes assessments; `POST /api/ai/risk-assessments/refresh` records a refreshed set. Scores never change a payment, route, or approval decision.
- **Route advice:** a weighted heuristic compares cost, settlement time, and FX impact across routes already eligible under deterministic corridor policy. Choose `balanced`, `lowest_cost`, `fastest`, or `lowest_fx` with `GET /api/payments/{id}/route-advice?objective=balanced`. The recommendation explains its trade-offs; operations must select a route explicitly.
- **Reconciliation suggestions:** the advisor ranks existing exact amount/currency candidates using payment-reference and value-date evidence, with confidence and reasons. `GET /api/reconciliation/suggestions` does not confirm a match or change reconciliation state; an authorized analyst must confirm it.
- **Read-only operations copilot:** `POST /api/copilot/query` retrieves only payment records visible to the selected demo role and approved local runbook snippets. Responses distinguish retrieved facts from inference and cite payment IDs, timeline events, simulator references, and runbook IDs. The copilot has no payment write tools.
- **AI Gateway audit trail:** local advisory results record the request and actor, use case, provider/model/version, schema metadata, input references, output, confidence, and timestamp. Operations and compliance roles can inspect recent records at `GET /api/ai/audit`; the in-memory log is capped at 1,000 entries and resets with the demo.
- **Evaluation suite:** run `npm run evaluate:ai` for deterministic checks of anomaly signals, route eligibility and ranking, reconciliation ordering, copilot grounding and role filtering, and audit metadata. These checks do not measure external model quality.

### AI architecture

The AI Gateway connects local advisory components to the UI and records their results. Payment controls stay in the normal application services, where a human must explicitly approve or act on recommendations.

```mermaid
flowchart LR
    User[Demo user] --> UI[Browser UI]
    UI --> API[Node.js HTTP API]
    API -->|advisory request| Gateway[AI Gateway]

    subgraph Advisory[Deterministic local AI capabilities]
      Risk[Versioned anomaly scorer]
      Insights[Seeded advisory insights]
      RouteAdvisor[Multi-objective route adviser]
      ReconAdvisor[Reconciliation evidence ranker]
      Copilot[Role-filtered read-only copilot]
    end

    Gateway -->|invoke| Risk
    Gateway -->|invoke| Insights
    Gateway -->|invoke with eligible candidates| RouteAdvisor
    Gateway -->|invoke with statement evidence| ReconAdvisor
    Gateway -->|invoke with role and question| Copilot
    Risk -->|assessment| Gateway
    Insights -->|advisory cards| Gateway
    RouteAdvisor -->|ranked routes| Gateway
    ReconAdvisor -->|ranked matches| Gateway
    Copilot -->|facts, inference, citations| Gateway

    API -->|check eligible routes| Policy[Deterministic route policy]
    Policy -->|route candidates| API
    API -->|build exact match candidates| Reconciliation[Reconciliation service]
    Reconciliation -->|statement and journal evidence| API
    Store[(In-memory payment data)] -->|synthetic payment features| Risk
    Store --> Insights
    Store -->|role-filtered records and timelines| Copilot
    Runbooks[Approved local runbooks] --> Copilot

    Gateway --> Audit[(In-memory AI audit log)]
    Gateway -->|advisory results and citations| API
    API --> UI

    UI -->|explicit human decision| API
    API --> Action[Payment and operations services]
    Action --> Controls[Approval, screening, route, and reconciliation controls]
    Controls --> Store
```

The arrows from the Gateway carry recommendations and evidence back to the application. They do not invoke payment-changing commands; role-checked services process any user decision separately.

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
