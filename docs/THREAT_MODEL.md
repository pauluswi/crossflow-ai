# CrossFlow AI Threat Model

**Status:** Local portfolio simulation  
**Updated:** 2026-12-11  
**Scope:** Node.js application, browser UI, demo role workflows, in-memory data, and the optional Docker/Helm deployment.

## Security boundary

CrossFlow AI is a single-process synthetic-data demonstration. The selectable roles and `X-Demo-Actor` header demonstrate authorization decisions; they do not authenticate a person. Treat every request header and browser value as user-controlled. This application is not approved for production payment processing, personal data, credentials, or public internet exposure.

The local launcher binds to `127.0.0.1`. The container binds to its interface inside the pod and the Helm chart exposes a ClusterIP service. Ingress is disabled by default. Enabling ingress does not add authentication, authorization identity, or TLS configuration.

## Assets and security goals

| Asset | Goal |
|---|---|
| Synthetic payment and beneficiary records | Keep local demo data within the intended trusted environment. |
| Payment lifecycle, journal, and reconciliation state | Preserve deterministic transitions, balanced postings, and auditability. |
| Demo role boundaries | Enforce workflow-specific command checks as a demonstration, while making the lack of authentication explicit. |
| AI assessments and copilot responses | Keep outputs advisory, retrieve only role-visible payment records, and retain source/version audit metadata. |
| Application source and static assets | Prevent path traversal, unsafe response types, and browser script injection. |

## Trust boundaries and threat actors

- Browser users can change the selected role, request body, URL, and `X-Demo-Actor` header.
- A process able to reach the HTTP listener can call endpoints directly without using the UI.
- A cluster user who can reach the optional Ingress or Service can submit arbitrary demo actor IDs.
- Synthetic fixtures and user-entered demo text are untrusted input to rendering and retrieval.

## Threats and current controls

| Threat | Current controls | Residual risk |
|---|---|---|
| Caller spoofs a demo role | Protected commands check the selected actor's role; unknown actor IDs are rejected. Security checks cover role-gated endpoints. | The actor ID is a caller-supplied header. Anyone with network access can select a known role. This is not authentication or production RBAC. |
| Unauthorized command changes shared demo state | Approval, screening, route, dispatch, return, reset, outbox, reconciliation, and model-refresh commands have server-side role checks. Maker-checker separation is checked in the payment service. | Demo state is shared, volatile, and resettable. No durable identity, session, or administrator boundary exists. |
| Unauthorized copilot retrieval | The copilot filters payment retrieval by the selected demo role and returns a non-disclosing response when an explicit payment ID is outside that scope. Responses cite retrieved records and runbooks. | The role used for filtering is spoofable. Runbook snippets are intentionally available to every role. |
| Reflected or stored script injection | Dynamic UI values are HTML-escaped; API data is synthetic; static documents receive a restrictive Content Security Policy and `X-Content-Type-Options: nosniff`. | Keep escaping at every HTML insertion point. This is not a substitute for browser security review. |
| Static path traversal | Static paths are resolved under `public/` and checked to remain inside that directory. The security runner probes an encoded traversal path. | Continue validating this if static file serving changes. |
| Oversized request consumes memory | JSON request bodies are limited to 32 KB; bounded query/reason lengths are validated. | No request rate limits, connection quotas, or workload isolation are configured. Do not expose the demo to untrusted networks. |
| Cross-origin or network interception | No CORS access is enabled; the local launcher uses loopback. Helm uses ClusterIP and disables Ingress by default. | Local HTTP has no TLS. Enabling an Ingress does not configure TLS or authentication. |
| Replica divergence or state loss | The Helm chart forces one replica and uses a recreate strategy. | All payments, audit rows, outbox events, journals, and reconciliation decisions are in memory and disappear on restart. |
| Dependency or secret compromise | Runtime uses Node's standard library and the chart mounts no secrets or service-account token. | The base image tag and runtime should be pinned and scanned for any controlled deployment. No image signature or SBOM workflow is included. |

## Automated security checks

Run `npm run security:check` to exercise local HTTP authorization, role-scoped copilot retrieval, input/body limits, security response headers, and static path traversal handling. The script invokes the app in-process with mock HTTP request/response objects and prints a JSON report. It does not open a listening socket or test a production identity provider, TLS termination, Kubernetes network policy, or resistance to denial-of-service attacks.

## Required before any production use

- Replace the demo actor header with authenticated identity and server-issued sessions or tokens.
- Enforce durable, policy-backed authorization and tenant boundaries on every read and write endpoint.
- Use persistent storage with transaction and audit guarantees; add backup, restore, and retention controls.
- Require TLS at the trusted edge, configure trusted proxy behavior, and restrict network reachability.
- Add rate limiting, request/concurrency limits, structured security logging, alerting, and secret management.
- Pin and scan the runtime image; publish an SBOM and apply a controlled image promotion process.
- Complete a separate architecture, threat, privacy, financial-control, and penetration review for the intended deployment.
