# CrossFlow AI Portfolio Overview

## Project summary

CrossFlow AI is a local portfolio simulation of institutional cross-border payments across Indonesia–Europe (`IDR/EUR`) and Indonesia–Singapore (`IDR/SGD`) corridors, including reverse directions. It demonstrates initiation, human approval and screening, deterministic route policy, simulated settlement, balanced journals, statement matching, returns and reversals, operational exceptions, and AI-assisted investigation.

The project demonstrates orchestration and operational controls. It does not move funds, connect to payment networks, use live FX data, or call an external model.

## Engineering highlights

- **Financial invariants:** decimal-safe FX and fee calculations; per-currency balanced journals; immutable reversal postings; idempotent state-changing commands.
- **Human control:** maker-checker separation; explicit compliance decisions; deterministic route eligibility; no AI-generated state changes.
- **Operational recovery:** network timeout remains ambiguous; operations can query the simulator reference; outbox failures remain visible and dead-letter after configured retry simulation.
- **Explainable AI boundary:** versioned anomaly rules, route and reconciliation advice, role-filtered copilot retrieval, source citations, and audit records through a provider-neutral gateway.
- **Repeatable local runtime:** dependency-free Node.js server, synthetic fixtures, resettable in-memory state, optional container and Helm packaging.
- **Security and evaluation:** threat model, role/input/path security checks, synthetic AI evaluation suite, and a generated local performance/resilience baseline.

## Demonstration paths

1. Submit a small `ID → EU` payment, select an eligible route, and simulate settlement.
2. Import a statement from the posted journal, inspect the suggestion evidence, and confirm the match.
3. Process a return and inspect the append-only reversal journal and outbox event.
4. Compare route objectives, inspect AI model audit records, or ask the role-filtered copilot a cited question.

See [DEMO_GUIDE.md](DEMO_GUIDE.md) for the full presenter sequence and optional timeout, screening, and maker-checker scenarios.

## Product screenshots

Captured from the running local application with synthetic seed data. All figures and payment records shown are simulated.

### Operations dashboard

![CrossFlow AI operations dashboard with payment, corridor, and queue summaries](screenshots/overview.png)

### Payment workbench

![CrossFlow AI payment workbench with synthetic cross-border instructions and workflow statuses](screenshots/payments.png)

### AI insights

![CrossFlow AI explainable synthetic anomaly assessments and advisory insights](screenshots/ai-insights.png)

## Technology and local commands

- Node.js 20+ and browser-native HTML, CSS, and JavaScript; no application dependencies.
- `./demo.sh` runs the local simulation.
- `npm test` runs dependency-free API workflow tests for the showcased payment lifecycle and control paths.
- `npm run evaluate:ai` runs deterministic synthetic AI evaluations.
- `npm run security:check` exercises local authorization and input/security boundaries.
- `npm run report:perf` regenerates the in-process performance and resilience report.
- `Dockerfile` and `helm/crossflow-ai` package the one-replica local demo.

## Current boundaries

This is not a production payment platform. Demo identity is a selectable header, all runtime records are in memory, and the local provider integrations are deterministic mocks. There is no real persistence, Kafka, live payment rail, external AI provider, TLS/auth deployment, multi-pod consistency, or scheme certification. The optional container chart is for a trusted local environment only.

## Supporting documents

- [Current architecture diagrams](ARCHITECTURE_CURRENT.md)
- [Original architecture baseline](arc42.md)
- [Product requirements](REQUIREMENT.md)
- [Threat model](THREAT_MODEL.md)
- [Performance and resilience report](PERFORMANCE_RESILIENCE_REPORT.md)
- [Demo guide](DEMO_GUIDE.md)
