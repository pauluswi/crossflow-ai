# CrossFlow AI

CrossFlow AI is a local portfolio simulation of cross-border payment operations. It uses synthetic data and deterministic mocks; it does not move funds or connect to payment networks.

## Run locally

Requirements: Node.js 20 or newer. No package installation or external services are needed.

```sh
./demo.sh
```

The launcher starts the server, waits until it is ready, opens <http://127.0.0.1:4173> when a browser launcher is available, and shuts down cleanly on Ctrl+C. Use `./demo.sh --no-open` to keep it in the terminal without opening a browser. Set `PORT` to choose another local port. The application stores demo payment data in process memory; restart the server to restore the seed data. `npm start` remains available as a direct server command.

## Current slice

- Responsive operations navigation shell and local simulation environment label.
- Analytics overview with KPIs, corridor mix, payment volume visualization, operational queues, and recent payments.
- Payment workbench with local search/status filters and reset-to-seed action.
- AI Insights page with deterministic advisory examples and confidence/version labels.
- Placeholder navigation for the next workbenches; a read-only copilot demonstration is available.
- Local JSON endpoints: `/api/health`, `/api/dashboard`, `/api/payments`, `/api/ai/insights`, and `POST /api/demo/reset`.

## Architecture and requirements

See [docs/arc42.md](docs/arc42.md) and [docs/REQUIREMENT.md](docs/REQUIREMENT.md). AI examples are mock recommendations; they do not change payment state. All content is synthetic.
