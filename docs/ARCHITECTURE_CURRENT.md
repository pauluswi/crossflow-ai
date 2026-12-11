# Current Architecture

**Status:** Implemented local simulation  
**Updated:** 2026-12-11

This view describes the running implementation. It is intentionally narrower than the long-term target in [arc42.md](arc42.md): one Node.js process, browser-native assets, synthetic fixtures, deterministic provider mocks, and in-memory state.

## Runtime and data flow

```mermaid
flowchart TB
    User[Demo user and selected role] --> Browser[Browser UI]
    Browser -->|same-origin HTTP and JSON| Http[Node.js HTTP app]

    subgraph App[Single Node.js process]
      Http --> Payment[Payment service]
      Http --> Routing[Routing service]
      Http --> Operations[Operations service]
      Http --> Reconciliation[Reconciliation service]
      Http --> Gateway[AI Gateway]
      Payment --> Ledger[Ledger service]
      Payment --> Outbox[Local event outbox]
      Routing --> Policy[Deterministic corridor policy]
      Reconciliation --> Match[Exact amount and currency matcher]
      Gateway --> Risk[Versioned anomaly scorer]
      Gateway --> RouteAdvice[Route adviser]
      Gateway --> ReconciliationAdvice[Reconciliation adviser]
      Gateway --> Copilot[Role-filtered read-only copilot]
      Operations --> Exceptions[Reconciliation exception records]
      Payment --> Store[(In-memory store)]
      Ledger --> Store
      Outbox --> Store
      Reconciliation --> Store
      Gateway --> Store
      Operations --> Store
    end

    subgraph Mocks[Deterministic local providers]
      FX[Indicative FX and fee mock]
      Screening[Screening mock]
      Network[Network outcome and pacs.008 mock]
      Runbooks[Approved local runbook snippets]
    end
    Payment --> FX
    Payment --> Screening
    Payment --> Network
    Copilot --> Runbooks

    subgraph Optional[Optional portfolio deployment]
      Image[Node 20 container]
      Chart[Helm chart: one replica, ClusterIP]
    end
    Http -. packaged as .-> Image
    Image -. deployed by .-> Chart
```

## Settled payment and reconciliation

```mermaid
sequenceDiagram
    actor Maker
    actor Ops as Payment operations
    participant UI as Browser UI
    participant API as HTTP app
    participant Pay as Payment service
    participant Sim as FX, screening, and network mocks
    participant Ledger as Ledger service
    participant Store as In-memory store
    participant Recon as Reconciliation service

    Maker->>UI: Submit synthetic payment
    UI->>API: Idempotent payment command
    API->>Pay: Validate and screen
    Pay->>Sim: Request mock quote, screening, route scenario
    Sim-->>Pay: Deterministic results
    Pay-->>UI: Ready for operations routing
    Ops->>UI: Review eligible routes and advisory
    UI->>API: Select route, then dispatch scenario
    API->>Pay: Dispatch once
    Pay->>Sim: Simulated network dispatch
    Sim-->>Pay: Settlement confirmed
    Pay->>Ledger: Post balanced settlement journal
    Ledger->>Store: Append immutable journal
    Pay->>Store: Record payment events and outbox event
    Ops->>UI: Generate statement and confirm candidate
    UI->>Recon: Import statement / confirm match
    Recon->>Store: Record statement and human match decision
```

## Return and reversal

```mermaid
sequenceDiagram
    actor Ops as Payment operations
    participant UI as Browser UI
    participant API as HTTP app
    participant Pay as Payment service
    participant Ledger as Ledger service
    participant Store as In-memory store
    Ops->>UI: Enter return reason for a settled payment
    UI->>API: POST return command with idempotency key
    API->>Pay: Verify status and role
    Pay->>Ledger: Append reversal journal
    Ledger->>Store: Preserve original; append inverted entries
    Pay->>Store: Mark returned, audit actor/reason, enqueue event
    Pay-->>UI: Return decision recorded
```

## Storage and deployment boundaries

- Runtime state includes payments, idempotency keys, outbox records, journals, statements, reconciliation exceptions, risk assessments, and AI audit events.
- `memoryStore.reset()` restores synthetic payment and dashboard seeds; application restart also clears all runtime state.
- The Helm chart uses one replica and a recreate rollout because no shared persistent store exists.
- The local role header is a workflow demonstration. It is not an identity or security boundary; see [THREAT_MODEL.md](THREAT_MODEL.md).
- There is no Kafka, database, live FX source, external model, or payment network connection.
