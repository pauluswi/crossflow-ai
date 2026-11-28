# CrossFlow AI — Architecture Documentation (arc42)

**Status:** Initial architecture baseline  
**Version:** 0.1  
**Date:** 2026-11-27  
**Related product requirements:** [REQUIREMENT.md](REQUIREMENT.md)

This document describes a local, portfolio-ready simulation of CrossFlow AI. It intentionally narrows the target architecture in the product requirements: the first implementation runs without Docker, a database, Kafka, identity services, live payment networks, or other external integrations. It uses synthetic data, in-memory state, and deterministic local mocks.

## 1. Introduction and goals

CrossFlow AI demonstrates the lifecycle of cross-border institutional payments across two simulated corridors: Indonesia ↔ Europe (IDR/EUR) and Indonesia ↔ Singapore (IDR/SGD). The application showcases payment initiation, validation, approval, screening, FX and fees, routing, network dispatch, settlement, ledger posting, reconciliation, and operational investigation.

The architecture prioritizes:

- A polished, near-production operations portal with persistent-feeling navigation and a useful analytics dashboard.
- Correct, explicit payment states and deterministic financial rules.
- AI capabilities as explainable decision support, never as authority for payment execution.
- A single-command or IDE-friendly local run experience with seeded synthetic data.
- Clear seams between domain behavior and local mock implementations so infrastructure can be added later without rewriting business rules.

### Scope constraints

- No Docker, database, Kafka, Redis, external identity provider, external AI provider, or live network integration in the initial implementation.
- Data is synthetic and held in process memory; restarting the application resets it to its seed state.
- Payment networks, FX, screening, statements, AI responses, and user roles are simulated.
- Any future move to persistent storage or external services requires a separate architecture decision and updated documentation.

## 2. Architecture constraints

| Constraint | Consequence |
|---|---|
| Local-only execution | Backend and frontend run directly on the developer machine. |
| No database | Repositories are in-memory implementations with deterministic seed/reset behavior. |
| No external integrations | Interfaces are backed by local deterministic simulators and fixtures. |
| Portfolio simulation only | UI and documentation identify simulated facts and synthetic data. |
| Human authority over payments | AI suggestions cannot transition payment state, approve, release, route, or post ledger entries. |
| Financial correctness | Use decimal-safe amounts and currency precision; every posted journal balances per currency. |
| UI quality | Provide a consistent navigation shell, responsive layouts, accessible controls, and complete loading/empty/error states. |

The first runnable slice uses the Node.js standard library for the local HTTP API and static serving, plus browser-native HTML, CSS, and JavaScript. This avoids package installation and external services. The implementation is intentionally dependency-free; replacing it with the Java/Spring Boot and Angular stack from the product requirements is a future architecture decision, not part of the current baseline.

## 3. Context and scope

### Business context

```mermaid
flowchart LR
    Maker[Corporate payment maker] --> Portal[CrossFlow AI local portal]
    Checker[Payment checker] --> Portal
    Analyst[Compliance / reconciliation analyst] --> Portal
    Ops[Payment operations] --> Portal
    Auditor[Auditor / read-only user] --> Portal
    Portal --> Core[Local payment application]
    Core --> Sim[Deterministic local simulators]
    Sim -. simulated outcomes .-> Core
    Core --> Portal
```

Users interact through the portal. The application processes business actions and reads/writes in-memory state. Local simulators return configured responses for screening, indicative FX, route availability, network status, settlement statements, and AI assistance. There is no connection to real financial institutions or payment rails.

### Technical context

```mermaid
flowchart TB
    Browser[Browser] <-->|HTTP / JSON| Web[Browser-native portal]
    Web <-->|REST / JSON| API[Node.js local API]
    API --> Domain[Payment and operations domain]
    Domain --> Store[In-memory repositories]
    Domain --> Mocks[Local mock providers]
    Mocks --> Fixtures[Seed data and scenario fixtures]
```

The current frontend and backend run in one local Node.js process, with browser UI assets served from the same origin. The backend is intended to be the authority for payment state transitions and business invariants as these workflows are implemented. The frontend presents server responses and captures human decisions; it does not enforce security or financial rules by hiding controls alone.

## 4. Solution strategy

- Start with a dependency-free local web application: one Node.js process serves a browser-native portal and JSON API.
- Keep domain logic framework-independent where practical. Domain services depend on interfaces for repositories, clock, ID generation, and simulated providers.
- Implement in-memory adapters first, with a deterministic seed dataset and a reset mechanism for repeatable demonstrations.
- Model payment lifecycle transitions explicitly, validate transition guards, and append timeline/audit records for material actions.
- Build the portal shell and analytics dashboard early, then connect workbenches to stable API contracts.
- Represent ISO 20022 messages with generated representative XML for the demo; clearly identify it as simulated and avoid claiming scheme certification or production XSD validation unless implemented.
- Implement AI views over deterministic local mock assessments first. Include rationale, confidence where applicable, evidence references, and model/template metadata in the response shape.
- Use local role simulation to demonstrate role-specific screens and actions. Treat it as a demo convenience, not production authentication.
- Keep UI state and backend state behavior explicit: simulated event progression is initiated by a user action or a documented local scenario, not by hidden background infrastructure.

## 5. Building block view

### Level 1: application components

```mermaid
flowchart LR
    subgraph UI[Browser portal]
      Shell[Navigation shell]
      Dashboard[Analytics dashboard]
      Payments[Payment workbench and initiation]
      Workbenches[Approvals, compliance, routing, reconciliation, cases]
      AIUI[AI insights and operations copilot]
    end
    subgraph Backend[Node.js local application]
      API[REST controllers / DTO mapping]
      Payment[Payment domain and state machine]
      Risk[Screening and risk assessment]
      FX[FX, fees, and routing]
      Network[Message generation and network simulation]
      Ledger[Ledger and reconciliation]
      Operations[Cases, queues, audit timeline]
      AI[AI advisory facade]
    end
    Repos[In-memory repositories]
    Providers[Local deterministic mock providers]
    Shell --> API
    Dashboard --> API
    Payments --> API
    Workbenches --> API
    AIUI --> API
    API --> Payment
    API --> Risk
    API --> FX
    API --> Network
    API --> Ledger
    API --> Operations
    API --> AI
    Payment --> Repos
    Risk --> Providers
    FX --> Providers
    Network --> Providers
    Ledger --> Repos
    Operations --> Repos
    AI --> Providers
```

### Level 2: backend responsibilities

| Building block | Responsibility |
|---|---|
| API layer | REST endpoints, input validation, stable errors, DTO mapping, local role context. |
| Payment domain | Canonical payment model, corridor validation, idempotency, lifecycle state machine, searchable/filterable paginated workbench, and payment audit timeline. |
| Approval and compliance | Maker-checker threshold simulation, deterministic local screening outcomes, role-checked analyst/checker dispositions, reason capture, and audit timeline entries. Pending screening or approval blocks the payment from becoming ready for routing. |
| FX and routing | Indicative quote and fee calculation using decimal strings and integer arithmetic; deterministic route eligibility and ranking. |
| Message and network simulation | Representative canonical-to-pacs.008 XML, deterministic acceptance/pending/reject/timeout/return/settlement outcomes, and simulator references. Timeouts remain ambiguous and do not trigger automatic resubmission. |
| Ledger and reconciliation | Balanced journal creation, synthetic statement matching, analyst confirmation. |
| Operations | Queues, cases, notes, audit events, dashboard aggregates. |
| AI advisory | Anomaly/delay/routing/reconciliation recommendations and read-only copilot responses. |
| In-memory repositories | Runtime state, seed/reset operations, lookup by IDs and filters. |
| Mock providers | Deterministic local implementations of screening, FX, route, network, and AI provider interfaces. |

### Frontend navigation map

The portal should use a shared application shell with a collapsible side navigation, top bar, breadcrumbs, profile/role selector for demo purposes, notifications, global search, and a persistent **Local simulation** environment indicator.

| Navigation item | Primary content |
|---|---|
| Overview | Analytics dashboard: volume/value, corridor mix, status distribution, processing time, exceptions, and operational queues. |
| Payments | Searchable/filterable payment workbench, initiation, details, timeline, and generated message view. |
| Approvals | Pending maker-checker tasks and decision evidence. |
| Compliance | Screening review queue, risk signals, and analyst disposition. |
| FX & Routing | Quote and fee details, eligible route comparison, rationale, and override simulation if enabled. |
| Reconciliation | Statement entries, proposed matches, unmatched items, and analyst confirmation. |
| Operations | Cases, delayed/failed/returned queues, assignment, notes, and audit history. |
| AI Insights | Anomaly flags, delay predictions, route recommendations, reconciliation assistance, and model metadata. |
| Copilot | Read-only natural-language investigation over authorized local mock data and approved mock runbooks. |
| Administration | Demo users/roles, corridor settings, and simulator scenario controls. |

## 6. Runtime view

### Successful payment scenario

```mermaid
sequenceDiagram
    actor Maker
    participant UI as Portal
    participant API as Application API
    participant Pay as Payment domain
    participant Mock as Local simulators
    participant Ledger as Ledger / reconciliation
    Maker->>UI: Create and submit payment
    UI->>API: Submit command + idempotency key
    API->>Pay: Validate, create, record timeline
    Pay->>Mock: Request screening, FX, eligible routes
    Mock-->>Pay: Deterministic fixture results
    Pay-->>UI: Pending approval or next permitted state
    actor Checker
    Checker->>UI: Approve payment
    UI->>API: Approval command
    API->>Pay: Verify actor and transition guard
    Pay->>Mock: Dispatch selected scenario
    Mock-->>Pay: Accepted and settled outcome
    Pay->>Ledger: Post balanced journal
    Ledger-->>Pay: Journal reference
    Pay-->>UI: Updated status and audit timeline
```

### Screening review scenario

1. Maker submits a payment matching a configured synthetic screening fixture.
2. Screening mock returns a review result with evidence references.
3. The payment enters the configured review state and is not dispatchable.
4. The application opens or associates an operations case.
5. An authorized demo analyst records a disposition and reason.
6. The backend validates the transition; only a permitted human action allows the workflow to continue.

### AI-assisted investigation scenario

1. The portal requests an assessment for a payment or asks the copilot a question.
2. The AI advisory facade retrieves only the local data allowed by the selected demo role.
3. A deterministic fixture/rule-based provider returns an answer or recommendation with confidence, rationale, source references, and version metadata.
4. The UI labels facts, rules, and AI-generated content separately.
5. The response cannot invoke a write action or change payment state.

## 7. Deployment view

The current development deployment is one locally run process:

```text
Developer machine
└── Node.js server (static browser UI + REST-style API + in-memory state)
```

No container runtime or external service is required. The frontend calls a configurable local API base URL. The backend starts with synthetic seed data, exposes health/status information, and provides a development reset action guarded as a local-only capability. Build and run instructions belong in the repository README once the implementation is established.

## 8. Cross-cutting concepts

### Domain and money

- Use a canonical payment model independent of XML/API representations.
- Represent amounts with decimal-safe types and explicit currency precision.
- Keep corridor-specific requirements in configuration objects rather than UI-only conditionals.
- Keep route eligibility deterministic; any AI ranking is advisory and limited to eligible routes.

### Lifecycle and audit

- Define allowed transitions and guards in one domain state machine.
- Record previous state, new state, actor, timestamp, reason, correlation ID, and scenario reference for material actions.
- Enforce idempotency for commands that could create duplicate payments or ledger effects.
- Treat ledger postings as immutable; represent correction as reversal/adjustment.

### AI governance

- AI is an advisory boundary with a stable assessment schema, even when backed only by fixtures.
- Record provider/model label, version, template version, timestamp, input references, output, and confidence where meaningful.
- Treat payment text and retrieved fixture content as untrusted data.
- Copilot tools are read-only; no generated answer can call a command endpoint.
- Low-confidence or unavailable responses are surfaced clearly and fall back to deterministic information or manual review.

### UI quality and accessibility

- Use consistent typography, spacing, color tokens, status badges, tables, filters, forms, dialogs, and notification patterns.
- Provide responsive behavior, keyboard navigation, accessible labels, visible focus, and non-color-only status cues.
- Ensure tables and charts have useful empty, loading, and error states.
- Dashboard cards and chart segments should link to filtered work queues where useful.
- Clearly label simulator outcomes, deterministic rule results, AI recommendations, and human decisions.

### Local determinism

- Seed data and scenario outcomes are reproducible.
- Inject a clock and ID generator where practical to make state and demo scenarios stable.
- Reset restores a known baseline; user-triggered actions remain visible until reset or restart.
- Avoid background jobs that make demos nondeterministic unless explicitly required and documented.

## 9. Architecture decisions

| ID | Decision | Rationale / consequence |
|---|---|---|
| ADR-001 | Begin as a dependency-free local web application | Keeps local setup simple; domain modules can be extracted as the implementation grows. |
| ADR-002 | Use in-memory repositories | Satisfies no-database constraint and makes seeded demos easy; state is lost on restart. |
| ADR-003 | Use deterministic local simulators | Makes outcomes repeatable without external integrations. |
| ADR-004 | Build navigation shell and dashboard as first-class UI | Establishes near-production information architecture and operational context early. |
| ADR-005 | AI is advisory and read-only | Preserves human authority and financial control requirements. |
| ADR-006 | Backend owns transitions and invariants | Prevents UI behavior from becoming the source of financial correctness. |
| ADR-007 | Synthetic fixtures only | Avoids real personal/payment data and external data dependencies. |

These are baseline decisions, not permanent commitments. Changes should be recorded with context, alternatives, and consequences.

## 10. Quality requirements

| Quality | Scenario / measure |
|---|---|
| Run simplicity | A developer can start the application locally using documented commands or IDE run configurations without Docker or service provisioning. |
| Repeatability | Reset and seed operations reproduce the same sample dashboard and workflow scenarios. |
| Financial integrity | Decimal-safe calculations; every posted journal balances per currency; duplicate commands do not duplicate effects. |
| Safety | AI outputs cannot trigger payment transitions; screening review blocks dispatch until authorized disposition. |
| Explainability | Route decisions expose eligibility and reason codes; AI outputs expose rationale, confidence where meaningful, and references. |
| Usability | Primary operational tasks are reachable through navigation, searchable/filterable where appropriate, and have clear status and feedback. |
| Visual quality | Shared design system and consistent page patterns create a coherent near-production operations portal across desktop and responsive widths. |
| Maintainability | Domain services are testable independently from local adapters and UI components. |
| Performance | Local synthetic datasets keep ordinary workbench and dashboard interactions responsive; formal portfolio targets are measured only when a repeatable test setup exists. |

## 11. Risks and technical debt

| Risk / limitation | Mitigation |
|---|---|
| In-memory state disappears on restart | Provide seed/reset behavior and visibly explain local demo persistence. |
| Local role selector can be mistaken for real security | Label it as demo role simulation; backend checks the selected demo role and maker-checker separation, but the selector is not authentication. |
| Mock behavior can look like real external processing | Use persistent simulator labels and synthetic references in UI and documentation. |
| UI breadth can outrun working domain flows | Deliver a thin, end-to-end vertical slice before adding all workbenches. |
| ISO XML may be mistaken for certified output | Identify it as representative unless pinned schemas/profile validation are actually implemented. |
| Rule-based “AI” can overstate capability | Label mock/rule-based results honestly and expose their source and version. |
| Single process limits resilience claims | Keep availability/throughput goals as future evaluation targets, not showcase claims. |

## 12. Glossary

| Term | Meaning |
|---|---|
| Corridor | Configured payment direction and rules, such as IDR→EUR or SGD→IDR. |
| Canonical payment | Internal payment representation independent of API and network message formats. |
| Simulator | Local deterministic component that represents an external participant or service. |
| Scenario key | Selected fixture that determines a repeatable mock outcome. |
| Maker-checker | Dual-control process in which the payment creator and approver are separate when policy requires it. |
| Route eligibility | Deterministic decision that a configured route can process a payment under corridor and policy rules. |
| AI assessment | Advisory output with explanation and traceability; it does not execute business actions. |
| Journal | Set of ledger entries whose debits and credits balance for each currency. |
| Local simulation | The runnable portfolio environment using synthetic data and mock outcomes, with no live funds or external rails. |

