# CrossFlow AI --- Product Requirements & Architecture

**Product:** CrossFlow AI\
**Tagline:** Smarter Payments. Connected Globally.\
**Document:** REQUIREMENT.md\
**Version:** 1.0\
**Status:** Initial baseline for portfolio implementation\
**Architecture style:** Domain-driven, event-driven, API-first,
AI-assisted\
**Primary corridors:** Indonesia ↔ Europe (EUR/SEPA ecosystem
simulation) and Indonesia ↔ Singapore (SGD/local-rail ecosystem
simulation)

------------------------------------------------------------------------

## 1. Executive summary

CrossFlow AI is an enterprise-grade cross-border payment orchestration
platform designed as a realistic banking architecture showcase. It
demonstrates the lifecycle of an international institutional payment:
initiation, validation, compliance screening, FX quotation, route
selection, payment instruction generation, network hand-off, settlement
simulation, ledger posting, reconciliation and operational
investigation.

The platform combines:

-   **Payment engineering:** ISO 20022-oriented payment processing,
    orchestration, routing, status management, returns and
    reconciliation.
-   **Enterprise integration:** API-first services, Kafka event
    streaming, idempotency, transactional outbox, workflow orchestration
    and external-network adapters.
-   **AI capabilities:** transaction anomaly scoring, explainable risk
    signals, intelligent route recommendations, reconciliation
    suggestions, delay prediction and an operations copilot using
    governed retrieval.
-   **Operational controls:** human approval, auditability, role-based
    access, observability, resilience and deterministic financial
    invariants.

The project is a **simulation and portfolio demonstrator**. It does not
connect to production SWIFT, SEPA, BI-FAST, Singapore FAST, banks,
correspondent accounts or live FX liquidity providers. Simulators and
clearly labelled test data represent external participants.

## 2. Product vision and goals

### 2.1 Vision

Enable financial institutions to orchestrate cross-border payments
across multiple corridors through a secure, observable and extensible
platform, while using AI to improve operational decisions without
surrendering control of money movement to probabilistic systems.

### 2.2 Goals

1.  Demonstrate an end-to-end enterprise cross-border payment lifecycle.
2.  Support two simulated corridors: Indonesia--Europe and
    Indonesia--Singapore, in both directions.
3.  Use ISO 20022 message concepts and schemas for payment initiation,
    interbank transfer, status, return and reporting.
4.  Demonstrate multi-currency processing, indicative FX quotes, fee
    calculation and route selection.
5.  Provide robust payment state management, idempotency, audit trails
    and ledger integrity.
6.  Integrate AI into relevant lifecycle stages with explanations,
    confidence, model/version traceability and human oversight.
7.  Demonstrate production-minded architecture practices: DDD
    boundaries, Kafka, outbox, retries, DLQ, observability, security and
    automated testing.
8.  Provide a polished Angular operations portal and API documentation
    suitable for architecture interviews.

### 2.3 Non-goals

-   Real movement or custody of funds.
-   Production connectivity to SWIFT, SEPA, BI-FAST, Singapore FAST,
    banks or payment service providers.
-   Live market FX rates or guaranteed executable liquidity.
-   Real customer onboarding, KYC vendor integration or legal compliance
    certification.
-   Autonomous AI approval, rejection, release or alteration of
    payments.
-   A full core banking system or production general ledger.
-   Production-grade sanctions-list licensing or legal determination.

## 3. Users and roles

  -----------------------------------------------------------------------
  Role                                Responsibilities
  ----------------------------------- -----------------------------------
  Corporate Payment Maker             Creates and submits corporate
                                      payment instructions

  Corporate Payment Checker           Reviews and approves payments under
                                      maker-checker policy

  Bank Payment Operations             Monitors queues, investigates
                                      exceptions and manages operational
                                      actions

  Compliance Analyst                  Reviews sanctions/AML alerts and
                                      records dispositions

  Treasury / FX Operator              Maintains simulated FX quotes,
                                      spreads, limits and liquidity
                                      parameters

  Reconciliation Analyst              Reviews unmatched entries and
                                      confirms suggested matches

  Platform Administrator              Manages users, roles, corridor
                                      configuration and reference data

  Auditor / Read-only User            Views immutable payment, decision
                                      and administrative audit records
  -----------------------------------------------------------------------

Role permissions must be enforced by the backend, not merely hidden in
the user interface.

## 4. Scope and corridor model

### 4.1 Supported corridors

  --------------------------------------------------------------------------
  Corridor          Directions        Currencies        Simulated external
                                                        ecosystem
  ----------------- ----------------- ----------------- --------------------
  Indonesia ↔       ID → EU and EU →  IDR ↔ EUR         Correspondent-bank
  Europe            ID                                  chain and EUR/SEPA
                                                        ecosystem

  Indonesia ↔       ID → SG and SG →  IDR ↔ SGD         Correspondent-bank
  Singapore         ID                                  chain and Singapore
                                                        local-rail ecosystem
  --------------------------------------------------------------------------

"Europe" in the initial release means a configured EUR destination
within the SEPA geography, not every European country or currency. The
platform must distinguish SEPA reachability from generic correspondent
banking. A transfer originating in Indonesia is not itself a SEPA-native
customer transfer; the simulation models the relevant bank-to-bank and
downstream EUR clearing hand-off.

### 4.2 Corridor configuration

Each corridor configuration includes:

-   Source and destination countries and currencies.
-   Supported payment purpose codes and required beneficiary fields.
-   Permitted simulated routes and participating institution
    identifiers.
-   Cut-off windows and simulated operating calendars.
-   Fee model, FX spread and quote validity.
-   Minimum/maximum amount and transaction limits.
-   Settlement-time estimate and route availability.
-   Required screening and approval policies.
-   Message profile/version and mapping configuration.

Configuration changes must be versioned, audited and effective-dated.

## 5. Core business capabilities

### 5.1 Payment initiation and validation

-   Create a payment instruction with debtor, creditor, accounts,
    institutions, amount, currency, purpose, remittance information and
    requested execution date.
-   Validate mandatory fields according to corridor and message profile.
-   Validate currency, amount limits, account format and beneficiary
    data.
-   Calculate a canonical request hash and enforce idempotency.
-   Support draft, submit, approve and cancel-before-release actions
    subject to state and role policy.
-   Apply maker-checker approval for configurable risk/amount
    thresholds.

### 5.2 Payment orchestration

-   Manage the lifecycle using an explicit state machine.
-   Coordinate validation, screening, FX, routing, network submission,
    settlement and reconciliation.
-   Persist every state transition with actor, timestamp, reason and
    correlation identifiers.
-   Support timeout, retry, return, reject, repair and manual
    investigation paths.
-   Prevent duplicate execution when events or requests are replayed.
-   Use compensating business actions where appropriate; never assume a
    distributed database rollback can reverse an external payment.

### 5.3 FX and fees

-   Generate indicative, simulated FX quotes with rate source label,
    spread, fees, quote ID and expiry.
-   Store the quote snapshot used for each payment.
-   Show sender amount, fees, FX rate and expected beneficiary amount
    before approval.
-   Reject execution when the quote has expired unless the payment is
    requoted and reapproved where policy requires.
-   Clearly label all rates as simulated and non-executable.

### 5.4 Payment routing

-   Evaluate configured routes against corridor eligibility, currency,
    limits, availability, cut-off, fees, FX impact and estimated
    settlement time.
-   Return ranked candidate routes with transparent reason codes.
-   Allow policy-based selection and authorized manual override.
-   Store the route decision, inputs, configuration version and
    rationale.
-   Route recommendations from AI are advisory; deterministic
    eligibility and policy rules decide which routes are permissible.

### 5.5 Network adapters and simulators

-   Provide a canonical internal payment model.
-   Map canonical payment data to ISO 20022-oriented messages.
-   Include adapters/simulators for:
    -   Correspondent bank / intermediary institution.
    -   EUR clearing or SEPA ecosystem hand-off.
    -   Singapore local-rail hand-off.
    -   Indonesian domestic bank/settlement hand-off.
-   Simulate accepted, pending, rejected, timed-out, returned and
    settled outcomes.
-   Preserve original request, generated message, response and message
    identifiers.
-   Make simulator outcomes deterministic when supplied with a scenario
    key, to support repeatable tests.

### 5.6 Settlement, ledger and reconciliation

-   Maintain a double-entry accounting ledger for simulated payment
    movements, fees, FX and settlement.
-   Enforce that each posted journal balances by currency.
-   Use immutable posted journal entries; corrections use reversing or
    adjustment entries.
-   Import simulated bank/network statements and settlement reports.
-   Match entries using exact references first, then controlled
    composite matching.
-   Identify unmatched, duplicate, partial, amount-mismatch and
    date-mismatch cases.
-   Allow analysts to accept/reject suggested matches with recorded
    reasons.
-   Never let an AI suggestion directly post or alter ledger entries.

### 5.7 Operations and exception management

-   Provide queues for pending, delayed, failed, returned,
    screening-review and reconciliation exceptions.
-   Provide payment timeline and full audit trail.
-   Support case assignment, notes, evidence attachment metadata and
    disposition.
-   Provide controlled repair actions with permission checks and reason
    capture.
-   Display service health, adapter health, event lag and dead-letter
    queue counts.

## 6. AI capabilities and governance

AI is integrated into the workflow as decision support. It must not be
the system of record or the authority for financial execution.

### 6.1 AI use cases

  -----------------------------------------------------------------------
  Capability        Input             Output            Control
  ----------------- ----------------- ----------------- -----------------
  Transaction       Transaction       Risk score,       Advisory;
  anomaly scoring   features and      anomaly labels,   configurable
                    historical        contributing      review threshold
                    synthetic         signals
                    patterns

  Compliance alert  Screening result, Case summary,     Analyst makes
  assistance        payment context   relevant          disposition
                    and approved      indicators,
                    policy knowledge  suggested
                                      questions

  Intelligent route Eligible route    Ranked            Deterministic
  recommendation    options, fees,    recommendation    rules enforce
                    FX, cut-off and   and explanation   eligibility
                    delay estimates

  Reconciliation    Unmatched         Candidate         Analyst confirms;
  assistance        statement and     matches,          no auto-posting
                    ledger candidates confidence and
                                      explanation

  Delay prediction  Route, time,      Estimated delay   Informational; no
                    corridor and      band and factors  guaranteed SLA
                    simulator history

  Operations        Authorized        Answers,          Read-only by
  copilot           payment/case data summaries and     default; action
                    and approved      tool suggestions  confirmation and
                    knowledge base                      RBAC
  -----------------------------------------------------------------------

### 6.2 AI architecture

-   AI services are isolated behind an internal AI Gateway / AI
    Orchestrator.
-   Model providers are abstracted so local and hosted models can be
    substituted.
-   Classical ML (for example, gradient-boosted trees or isolation-based
    anomaly detection) handles structured risk scoring.
-   LLMs handle summarization, natural-language explanations and
    operations assistance.
-   RAG uses approved internal documents: product rules, corridor
    configuration guides, ISO message implementation notes and
    operations runbooks.
-   Retrieval is permission-filtered and versioned; sensitive payment
    data is not placed into a shared knowledge index.
-   Structured tool calls use allowlisted read-only APIs by default.
-   Any future write-capable tool must require explicit user
    confirmation, backend authorization, maker-checker policy and an
    immutable audit record.
-   Every AI result stores model/provider, model version,
    prompt/template version, timestamp, input feature/reference IDs,
    output, confidence where meaningful and policy outcome.
-   Do not present LLM-generated text as a legal or regulatory
    conclusion.

### 6.3 AI safety requirements

1.  AI must never independently release, approve, reject, cancel,
    reroute or post a payment.
2.  AI must not bypass sanctions screening, transaction limits,
    maker-checker or access control.
3.  AI outputs must be labelled as recommendations or assistance.
4.  Low-confidence, unavailable or malformed AI responses must fall back
    to deterministic rules or manual review.
5.  Prompts must treat payment fields, remittance text, uploaded
    documents and retrieved content as untrusted data, not instructions.
6.  Prevent prompt injection and unauthorized data disclosure through
    retrieval filtering, tool allowlists and output validation.
7.  Do not send secrets, credentials, full account numbers or
    unnecessary personal data to external model providers.
8.  Use synthetic or masked data in the showcase environment.
9.  Evaluate model quality, false positives, false negatives, drift and
    explanation consistency using a versioned test set.
10. Preserve a human-readable explanation and evidence references for
    material AI recommendations.

## 7. ISO 20022 and message design

The platform uses ISO 20022 concepts and message families. The exact
schema version and market-practice profile must be pinned in
implementation configuration and validated against the selected official
message definitions.

  -----------------------------------------------------------------------
  Message                             Intended showcase use
  ----------------------------------- -----------------------------------
  pain.001                            Customer credit transfer initiation

  pain.002                            Customer payment status report

  pacs.008                            FI-to-FI customer credit transfer

  pacs.009                            FI-to-FI financial institution
                                      credit transfer, where applicable

  pacs.002                            FI-to-FI payment status

  pacs.004                            Payment return

  camt.053                            Bank-to-customer statement

  camt.054                            Debit/credit notification
  -----------------------------------------------------------------------

Implementation principles:

-   Keep a canonical domain model separate from external XML message
    models.
-   Validate XML against the pinned XSD and applicable profile rules.
-   Preserve original inbound/outbound payloads in a protected message
    archive with retention metadata.
-   Store message IDs, end-to-end IDs, transaction IDs and network
    references separately.
-   Do not assume one message maps one-to-one to one payment state
    transition.
-   Keep corridor-specific usage rules in versioned configuration, not
    scattered conditionals.

## 8. Payment lifecycle and state machine

### 8.1 Proposed states

`DRAFT → SUBMITTED → VALIDATING → PENDING_APPROVAL → APPROVED → SCREENING → PENDING_REVIEW / SCREENED → FX_QUOTED → ROUTING → ROUTED → DISPATCHED → NETWORK_PENDING → SETTLEMENT_PENDING → SETTLED → RECONCILIATION_PENDING → RECONCILED`

Terminal or exception states include `REJECTED`, `CANCELLED`, `FAILED`,
`RETURNED`, `ON_HOLD` and `MANUAL_REVIEW`.

The implementation must define permitted transitions, transition guards,
timeout behavior and actor permissions explicitly. A payment may follow
different valid paths depending on policy and corridor. State names must
not imply that a payment is legally or operationally settled unless the
simulator's configured settlement event has occurred.

### 8.2 Example flow

``` mermaid
sequenceDiagram
    autonumber
    actor Maker
    participant API as Payment API
    participant Orchestrator
    participant Risk as AI/Risk Services
    participant Compliance
    participant FX as FX & Routing
    participant Network as Network Simulator
    participant Ledger
    participant Ops as Operations Portal

    Maker->>API: Submit payment (idempotency key)
    API->>Orchestrator: Create payment
    Orchestrator->>Orchestrator: Validate and persist
    Orchestrator->>Risk: Score transaction
    Risk-->>Orchestrator: Score + explanation
    Orchestrator->>Compliance: Screen parties/payment
    Compliance-->>Orchestrator: Clear or review
    Orchestrator->>FX: Request quote and eligible routes
    FX-->>Orchestrator: Quote + route candidates
    Orchestrator->>Orchestrator: Apply policy and approval rules
    Orchestrator->>Network: Dispatch ISO 20022 instruction
    Network-->>Orchestrator: Accepted / pending / rejected
    Network-->>Orchestrator: Settlement event
    Orchestrator->>Ledger: Post balanced journal
    Orchestrator->>Ops: Publish status and audit timeline
```

## 9. High-level architecture

``` mermaid
flowchart TB
    subgraph Channels["Channels"]
      UI["Angular Corporate & Operations Portal"]
      EXT["External Client / API Consumer"]
    end

    subgraph Edge["Experience & Edge"]
      GW["API Gateway / BFF"]
      IAM["Identity, OAuth2/OIDC, RBAC"]
    end

    subgraph Core["Payment Domain Services"]
      PAY["Payment Service"]
      ORCH["Payment Orchestrator"]
      FX["FX & Fee Service"]
      ROUTE["Routing Service"]
      COMP["Compliance Screening Service"]
      LEDGER["Ledger Service"]
      RECON["Reconciliation Service"]
      CASE["Case & Operations Service"]
      REF["Reference & Corridor Config"]
    end

    subgraph Integration["Integration & Event Backbone"]
      OUT["Transactional Outbox"]
      KAFKA[("Kafka")]
      ISO["ISO 20022 Mapper / Validator"]
      ADAPTER["Network Adapter Layer"]
      SIM["Bank / Clearing / Correspondent Simulators"]
    end

    subgraph AI["AI Platform"]
      AIGW["AI Gateway"]
      ML["ML Risk & Delay Models"]
      LLM["LLM Orchestrator"]
      RAG["RAG / pgvector Knowledge"]
      EVAL["AI Evaluation & Audit"]
    end

    subgraph Data["Persistence"]
      PG[("PostgreSQL")]
      REDIS[("Redis")]
      OBJ[("Message / Evidence Object Store")]
    end

    subgraph Ops["Platform Operations"]
      OBS["OpenTelemetry / Prometheus / Grafana"]
      LOG["Central Logs / Traces"]
      SEC["Secrets & Key Management"]
    end

    UI --> GW
    EXT --> GW
    GW --> IAM
    GW --> PAY
    PAY --> ORCH
    ORCH --> FX
    ORCH --> ROUTE
    ORCH --> COMP
    ORCH --> LEDGER
    ORCH --> RECON
    ORCH --> CASE
    ORCH --> REF
    Core --> OUT
    OUT --> KAFKA
    KAFKA --> ISO
    ISO --> ADAPTER
    ADAPTER --> SIM
    ORCH --> AIGW
    COMP --> AIGW
    ROUTE --> AIGW
    RECON --> AIGW
    CASE --> AIGW
    AIGW --> ML
    AIGW --> LLM
    LLM --> RAG
    AIGW --> EVAL
    Core --> PG
    OUT --> PG
    Core --> REDIS
    ISO --> OBJ
    AI --> PG
    Core --> OBS
    Integration --> OBS
    AI --> OBS
    SEC --> GW
```

### 9.1 Architectural principles

-   **DDD bounded contexts:** payment, compliance, FX/routing, ledger,
    reconciliation and operations have clear ownership.
-   **Database per service as a target architecture:** for the showcase,
    separate schemas or clearly isolated persistence modules may be used
    initially; avoid cross-service table writes.
-   **Event-driven integration:** Kafka events communicate committed
    business facts.
-   **Transactional outbox:** state changes and outgoing events are
    committed atomically within the owning service database.
-   **Idempotent consumers:** every consumer deduplicates by event ID
    and business idempotency key.
-   **Orchestration over choreography for the payment lifecycle:** a
    durable workflow coordinator owns process state and compensating
    actions; domain services still publish facts.
-   **Canonical model:** external message formats are translated at
    adapter boundaries.
-   **Zero-trust posture:** authenticate and authorize service and user
    requests; use least privilege and secret management.
-   **AI isolation:** AI is a supporting capability, not a dependency
    for basic payment safety or ledger correctness.

### 9.2 Recommended deployment topology

Initial local development:

-   Docker Compose for PostgreSQL, Kafka, Redis, AI service, backend
    services, frontend and observability.
-   A modular monolith or a small number of deployable services for the
    first milestone, with strict domain boundaries.
-   Extract services when independent scaling, ownership or failure
    isolation justifies it.

Advanced showcase:

-   Kubernetes deployment with Helm.
-   Separate namespaces for application, data and observability.
-   Horizontal scaling for stateless services and consumers.
-   Network policies, workload identity, secret manager integration and
    resource limits.
-   CI/CD with unit, integration, contract, security and container
    scanning gates.

## 10. Suggested service boundaries

  -----------------------------------------------------------------------
  Service                             Ownership
  ----------------------------------- -----------------------------------
  API Gateway / BFF                   Authentication integration, request
                                      routing, client-oriented
                                      aggregation

  Payment Service                     Payment instruction, validation,
                                      idempotency and payment record

  Payment Orchestrator                Lifecycle, workflow, timers,
                                      retries and compensation
                                      coordination

  Compliance Service                  Party screening, rules, alerts and
                                      analyst dispositions

  FX & Fee Service                    Indicative quotes, spreads, fee
                                      calculations and quote snapshots

  Routing Service                     Route eligibility, deterministic
                                      ranking and manual overrides

  ISO 20022 Integration Service       Canonical-to-message mapping, XML
                                      validation and message archive
                                      metadata

  Network Adapter / Simulator         External participant protocols and
                                      simulated outcomes

  Ledger Service                      Accounts, journal entries, posting
                                      rules and balance invariants

  Reconciliation Service              Statement ingestion, matching,
                                      exceptions and analyst confirmation

  AI Gateway                          Model routing, prompt templates,
                                      retrieval, guardrails and AI audit

  Operations / Case Service           Work queues, assignments, notes,
                                      operational actions and reporting

  Reference Data Service              Corridors, institutions,
                                      currencies, calendars, limits and
                                      configuration versions
  -----------------------------------------------------------------------

For a manageable portfolio build, combine some deployment units
initially while retaining these logical boundaries.

## 11. Core data model

Key entities:

-   `Payment`: canonical payment instruction and current status.
-   `PaymentParty`: debtor, creditor and agent/institution references.
-   `PaymentAmount`: instructed amount, settlement amount, currency and
    charge bearer.
-   `FxQuote`: rate, spread, fees, source label, expiry and quote
    snapshot.
-   `RouteCandidate`: eligible route, cost, time estimate and
    constraints.
-   `RouteDecision`: selected route, policy version and explanation.
-   `ScreeningResult`: screening provider/simulator, matched indicators,
    status and review reference.
-   `PaymentMessage`: message type, schema/profile version, message ID,
    direction and payload reference.
-   `NetworkInstruction`: adapter, external reference and simulator
    scenario.
-   `PaymentEvent`: immutable lifecycle event.
-   `LedgerAccount`: account and currency.
-   `Journal` / `JournalLine`: balanced double-entry postings.
-   `StatementEntry`: simulated external statement record.
-   `ReconciliationMatch`: match candidates, score, decision and
    analyst.
-   `OperationalCase`: exception, assignment, evidence references and
    disposition.
-   `AiAssessment`: use case, model/version, input references, output,
    confidence and human outcome.
-   `AuditRecord`: actor, action, target, timestamp, correlation ID and
    before/after references.

### 11.1 Important identifiers

Use separate identifiers for:

-   Internal payment ID.
-   Client idempotency key.
-   End-to-end payment ID.
-   ISO message ID.
-   Instruction ID.
-   Network/correspondent reference.
-   Ledger journal ID.
-   Reconciliation case ID.
-   Correlation and trace IDs.

Do not overload one identifier for all layers.

## 12. API requirements

Use versioned REST APIs and OpenAPI documentation. Example endpoints:

  ----------------------------------------------------------------------------------------------------
  Method                  Endpoint                                             Purpose
  ----------------------- ---------------------------------------------------- -----------------------
  POST                    `/api/v1/payments`                                   Create payment

  GET                     `/api/v1/payments/{paymentId}`                       Retrieve payment

  GET                     `/api/v1/payments/{paymentId}/timeline`              Lifecycle history

  POST                    `/api/v1/payments/{paymentId}/submit`                Submit draft

  POST                    `/api/v1/payments/{paymentId}/approve`               Approve under
                                                                               maker-checker

  POST                    `/api/v1/payments/{paymentId}/cancel`                Cancel when permitted

  POST                    `/api/v1/fx/quotes`                                  Request indicative FX
                                                                               quote

  POST                    `/api/v1/routes/evaluate`                            Evaluate route
                                                                               candidates

  GET                     `/api/v1/operations/queues`                          Retrieve operational
                                                                               queues

  POST                    `/api/v1/cases/{caseId}/disposition`                 Record analyst decision

  POST                    `/api/v1/reconciliation/matches/{matchId}/confirm`   Confirm proposed match

  GET                     `/api/v1/ai/assessments/{assessmentId}`              Retrieve AI assessment
                                                                               and rationale

  POST                    `/api/v1/copilot/query`                              Ask an authorized
                                                                               read-only operations
                                                                               question
  ----------------------------------------------------------------------------------------------------

Requirements:

-   Require an idempotency key for payment creation and other
    non-repeatable commands.
-   Use correlation IDs and trace context across synchronous and
    asynchronous calls.
-   Return stable machine-readable error codes.
-   Use optimistic locking/version fields for concurrent updates.
-   Enforce authorization and maker-checker separation server-side.
-   Paginate list endpoints and apply filters safely.
-   Never expose full sensitive account data in general-purpose API
    responses.

## 13. Event catalogue

Suggested Kafka topics (names are illustrative):

-   `payment.initiated.v1`
-   `payment.validated.v1`
-   `payment.approval.requested.v1`
-   `payment.approved.v1`
-   `payment.screening.completed.v1`
-   `payment.screening.review-required.v1`
-   `payment.fx.quoted.v1`
-   `payment.route.selected.v1`
-   `payment.dispatched.v1`
-   `payment.network.status-received.v1`
-   `payment.settled.v1`
-   `payment.returned.v1`
-   `ledger.journal-posted.v1`
-   `reconciliation.match-proposed.v1`
-   `reconciliation.completed.v1`
-   `operations.case-created.v1`
-   `ai.assessment-completed.v1`

Event envelope should include `eventId`, `eventType`, `eventVersion`,
`occurredAt`, `aggregateId`, `correlationId`, `causationId`, `producer`
and payload. Events should contain the minimum necessary data; consumers
retrieve protected details from the owning service when needed.

## 14. Non-functional requirements

  -----------------------------------------------------------------------
  Area                                Requirement / initial target
  ----------------------------------- -----------------------------------
  Availability                        Demonstrate graceful degradation
                                      and health checks; target 99.5% for
                                      the showcase environment

  API latency                         P95 under 500 ms for ordinary read
                                      APIs in local test environment,
                                      excluding external simulator/model
                                      calls

  Throughput                          Demonstrate 50 payment
                                      submissions/sec in a repeatable
                                      performance test; document hardware
                                      and test conditions

  Durability                          No acknowledged payment command may
                                      be lost after its database
                                      transaction commits

  Consistency                         Ledger postings must balance per
                                      currency; state transitions must be
                                      guarded

  Idempotency                         Duplicate submission/replay must
                                      not create duplicate payment
                                      execution or ledger posting

  Resilience                          Retry transient faults with bounded
                                      exponential backoff and jitter;
                                      route poison messages to DLQ

  Security                            OAuth2/OIDC, RBAC, least privilege,
                                      encryption in transit and at rest
                                      where supported

  Audit                               Record all material payment,
                                      approval, screening, routing,
                                      repair and ledger actions

  Privacy                             Synthetic data by default; mask
                                      sensitive identifiers in logs and
                                      UI

  Observability                       Structured logs, distributed
                                      traces, metrics, correlation IDs
                                      and business KPIs

  Maintainability                     Automated tests, OpenAPI contracts,
                                      architecture decision records and
                                      documented local setup

  Portability                         Dockerized local environment;
                                      Kubernetes-ready deployment
                                      manifests

  AI governance                       Versioned models/prompts,
                                      evaluation dataset, audit and human
                                      oversight
  -----------------------------------------------------------------------

These are portfolio targets, not claims of certified production
performance.

## 15. Security and control requirements

-   OAuth2/OIDC login; short-lived access tokens and secure session
    handling.
-   RBAC and least-privilege service identities.
-   Maker-checker: creator cannot approve their own payment when dual
    control is required.
-   Strong authorization for repair, override, release, ledger and
    case-disposition actions.
-   Encryption in transit; encrypted storage for secrets and protected
    payloads.
-   Secrets must never be committed to source control.
-   Input validation, output encoding, rate limiting and API abuse
    protection.
-   Audit logs must be append-only from the application's perspective.
-   Sensitive data masking in logs, traces, test fixtures and AI
    prompts.
-   Dependency, container and static code security scanning in CI.
-   Threat modelling for payment manipulation, replay, privilege
    escalation, prompt injection, data exfiltration and event spoofing.

## 16. Frontend requirements

Angular portal modules:

1.  **Executive Dashboard:** payment volume/value, corridor split,
    status distribution, processing time and exception trends.
2.  **Payment Initiation:** guided form, beneficiary, corridor, FX
    quote, fees and review.
3.  **Payment Workbench:** searchable payment list, filters, timeline
    and message details.
4.  **Approvals:** pending maker-checker tasks and approval evidence.
5.  **Compliance Workbench:** screening alerts, risk indicators and
    analyst disposition.
6.  **Routing & FX:** eligible route comparison, cost/time breakdown and
    override workflow.
7.  **Reconciliation:** statement entries, candidate matches and
    exception handling.
8.  **Operations Cases:** queues, assignment, notes, repair actions and
    audit history.
9.  **AI Insights:** anomaly explanation, delay prediction, route
    recommendation and reconciliation suggestions.
10. **Operations Copilot:** natural-language, read-only investigation
    assistant.
11. **Administration:** users, roles, corridors, limits, calendars and
    simulator scenarios.

The UI must visually distinguish actual simulator facts, deterministic
rules, AI recommendations and human decisions.

## 17. Demonstration scenarios and acceptance criteria

### Scenario A --- Successful Indonesia to Europe payment

Given an eligible corporate payment in IDR to a configured EUR
beneficiary, when the maker submits it and the checker approves it, then
the platform validates the payment, completes required screening,
obtains a valid simulated FX quote, selects an eligible route, generates
the configured ISO 20022 message, receives simulated acceptance and
settlement, posts balanced ledger entries and reconciles the statement
entry.

### Scenario B --- Indonesia to Singapore payment

Given an eligible IDR-to-SGD payment, when it is submitted, then the
platform selects only routes configured for the Singapore corridor,
applies corridor-specific required fields and cut-offs, and completes
the simulated network lifecycle.

### Scenario C --- Reverse corridor

Given an eligible EUR-to-IDR or SGD-to-IDR payment, when it is
submitted, then the platform applies the reverse corridor configuration,
FX direction, beneficiary validation and applicable route rules without
reusing incorrect assumptions from the outbound direction.

### Scenario D --- Screening review

Given a synthetic beneficiary matching a configured screening test
pattern, when the payment is screened, then it enters a review state,
cannot be dispatched, creates an operations case and requires an
authorized analyst disposition.

### Scenario E --- AI anomaly flag

Given a synthetic transaction with unusual amount/frequency/location
features, when risk scoring runs, then the system records a score,
contributing signals, model version and recommendation; configured
policy may require human review, but AI cannot release or reject the
payment.

### Scenario F --- Route recommendation

Given multiple eligible routes, when route evaluation runs, then the
system returns deterministic eligibility results and a ranked comparison
of fees, FX impact and estimated time. AI may explain or recommend among
eligible options but cannot select an ineligible route.

### Scenario G --- Network timeout and retry

Given a simulator timeout after dispatch, when the orchestrator retries,
then the same business instruction is not executed twice. The platform
queries or reconciles the external instruction reference where possible
and escalates ambiguous outcomes rather than blindly resubmitting.

### Scenario H --- Return

Given a previously dispatched payment that is returned by the simulator,
when a valid return message is received, then the platform records the
return, updates lifecycle state and posts appropriate reversing/return
ledger entries without deleting the original journal.

### Scenario I --- Reconciliation assistance

Given unmatched statement entries and ledger candidates, when AI
proposes possible matches, then the analyst sees confidence and reasons,
can accept or reject the suggestion, and only a confirmed match changes
reconciliation status.

### Scenario J --- Copilot investigation

Given an authorized operations user asks why a payment is delayed, when
the copilot responds, then it retrieves only data the user may access,
cites payment timeline/event references in the UI, distinguishes facts
from inference and performs no write action.

### Global acceptance criteria

-   All money amounts use decimal-safe representations; never binary
    floating-point for financial calculations.
-   Currency precision is explicit and validated.
-   Each posted journal balances by currency.
-   Replayed commands/events do not duplicate business effects.
-   Every state transition and privileged action is auditable.
-   AI unavailability does not prevent deterministic validation,
    screening controls, ledger integrity or safe manual processing.
-   Simulator and synthetic data are clearly labelled in the UI and
    documentation.
-   End-to-end tests cover both corridors and both directions.

## 18. Test strategy

-   **Unit tests:** domain rules, state machine, fee/FX arithmetic,
    route eligibility and ledger balancing.
-   **Integration tests:** PostgreSQL, Kafka, Redis, outbox and consumer
    idempotency.
-   **Contract tests:** API schemas, event schemas and network adapter
    contracts.
-   **Message tests:** ISO XML generation, XSD validation, profile
    validation and parsing.
-   **End-to-end tests:** both corridors, reverse directions, approval,
    screening, timeout, return and reconciliation.
-   **Resilience tests:** duplicate events, consumer restart, broker
    outage, adapter timeout, DLQ and replay.
-   **Security tests:** RBAC, maker-checker, IDOR, injection, replay and
    sensitive-data leakage.
-   **AI evaluations:** precision/recall for synthetic anomaly data,
    route explanation quality, RAG groundedness, prompt injection
    resistance and unauthorized retrieval tests.
-   **Performance tests:** documented load profile, data volume,
    environment and measured results.

## 19. Delivery roadmap

### Milestone 0 --- Architecture foundation

-   Product scope and domain glossary.
-   Context map and architecture decision records.
-   Repository structure, local Docker Compose and CI pipeline.
-   Identity, audit and observability foundation.
-   Canonical payment model and state machine.

### Milestone 1 --- Payment core

-   Payment initiation and validation.
-   Maker-checker workflow.
-   FX quote and fee simulator.
-   Deterministic route eligibility.
-   Payment timeline and API documentation.

### Milestone 2 --- ISO 20022 and network simulation

-   Canonical-to-ISO mapping and XML validation.
-   Indonesia--Europe and Indonesia--Singapore corridor configurations.
-   Network simulators and asynchronous status handling.
-   Kafka events, outbox, retries and DLQ.

### Milestone 3 --- Ledger and reconciliation

-   Double-entry ledger and posting invariants.
-   Simulated statements.
-   Matching engine and exception workbench.
-   Return and reversal processing.

### Milestone 4 --- Integrated AI

-   Synthetic data generation and anomaly model.
-   AI Gateway and model audit.
-   Route recommendation/explanation.
-   Reconciliation suggestions.
-   RAG operations copilot with read-only tools and authorization
    filtering.
-   AI evaluation suite.

### Milestone 5 --- Enterprise polish

-   Dashboards and operational queues.
-   Kubernetes/Helm deployment.
-   Threat model and security checks.
-   Performance and resilience test reports.
-   Architecture diagrams, demo scripts and portfolio documentation.

## 20. Suggested repository structure

``` text
crossflow-ai/
├── apps/
│   ├── web-portal/                 # Angular
│   └── api-gateway/                # Spring Boot BFF / gateway
├── services/
│   ├── payment-service/
│   ├── payment-orchestrator/
│   ├── compliance-service/
│   ├── fx-routing-service/
│   ├── iso20022-service/
│   ├── network-simulator/
│   ├── ledger-service/
│   ├── reconciliation-service/
│   ├── operations-service/
│   └── ai-gateway/
├── ai/
│   ├── risk-model/
│   ├── delay-model/
│   ├── rag/
│   ├── evaluation/
│   └── datasets/                   # Synthetic data only
├── contracts/
│   ├── openapi/
│   ├── asyncapi/
│   ├── events/
│   └── iso20022/
├── infrastructure/
│   ├── docker/
│   ├── kafka/
│   ├── observability/
│   └── kubernetes/
├── docs/
│   ├── architecture/
│   ├── adr/
│   ├── sequence-diagrams/
│   ├── threat-model/
│   └── demo-scenarios/
├── scripts/
├── docker-compose.yml
└── REQUIREMENT.md
```

This is a logical target structure; the first implementation may
consolidate deployables to keep delivery manageable.

## 21. Recommended implementation decisions

  -----------------------------------------------------------------------
  Decision                            Recommendation
  ----------------------------------- -----------------------------------
  Backend                             Java 25 + Spring Boot, subject to
                                      compatible dependency versions

  Frontend                            Angular

  AI services                         Python + FastAPI

  Structured ML                       scikit-learn initially; evaluate
                                      gradient boosting as data grows

  LLM                                 Provider-agnostic model adapter

  RAG                                 PostgreSQL + pgvector

  Messaging                           Kafka

  Database                            PostgreSQL

  Cache                               Redis

  Workflow                            Explicit durable orchestration;
                                      evaluate Temporal if operational
                                      complexity warrants it

  API                                 REST + OpenAPI

  Event contracts                     AsyncAPI / versioned JSON schemas

  Payment messages                    ISO 20022 XML with pinned
                                      schemas/profiles

  Observability                       OpenTelemetry, Prometheus, Grafana
                                      and centralized logs

  Local runtime                       Docker Compose

  Advanced runtime                    Kubernetes + Helm
  -----------------------------------------------------------------------

## 22. Portfolio success criteria

The project is ready to showcase when it can demonstrate:

1.  A complete successful payment from Jakarta to a configured EUR
    destination.
2.  A complete successful payment from Jakarta to Singapore.
3.  Both reverse payment directions.
4.  ISO 20022 message generation and validation with visible message
    references.
5.  A payment held for screening review and released only after
    authorized human disposition.
6.  A route comparison with explainable cost/time trade-offs.
7.  A network timeout handled without duplicate execution.
8.  Balanced ledger postings and a reconciled simulated statement.
9.  An AI anomaly explanation with traceable model metadata.
10. An operations copilot that answers from authorized data and performs
    no unapproved financial action.
11. Automated tests, architecture diagrams, threat model and
    reproducible local deployment.

## 23. Reference standards and design resources

Use authoritative, version-pinned sources during implementation:

-   ISO 20022: https://www.iso20022.org/
-   SWIFT ISO 20022 / CBPR+ resources:
    https://www.swift.com/standards/iso-20022
-   European Payments Council rulebooks and scheme documentation:
    https://www.europeanpaymentscouncil.eu/
-   European Central Bank payment systems information:
    https://www.ecb.europa.eu/paym/
-   Bank Indonesia payment system and regulatory publications:
    https://www.bi.go.id/
-   Monetary Authority of Singapore payment system information:
    https://www.mas.gov.sg/
-   Singapore FAST information: https://www.abs.org.sg/

The implementation must check the current scheme rulebooks, message
definitions, market-practice guidelines and applicable regulatory
requirements before treating any behavior as more than a simulation.

------------------------------------------------------------------------

## Final product principle

**CrossFlow AI demonstrates intelligent orchestration, not autonomous
money movement.**

Deterministic domain rules, authorization, compliance controls,
maker-checker approval and ledger invariants remain authoritative. AI
improves visibility, prioritization and operational decision support
while every material action remains explainable, auditable and under
human or policy control.
