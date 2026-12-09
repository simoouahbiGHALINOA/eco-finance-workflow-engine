# eco-finance-workflow-engine

A deterministic state machine for operational portfolio statement-close workflows.

## What it does

Create a workflow with a workflow and portfolio ID, then advance it through `awaiting_reconciliation`, `positions_reconciled`, `cash_reviewed`, `statement_ready`, and `archived`. Only the corresponding documented actions are accepted. Each transition appends an immutable sequence entry. The HTTP API stores workflows in memory and exposes `POST /workflows`, `GET /workflows/{id}`, and `POST /workflows/{id}/transitions`.

The sample is synthetic and tracks operational status only; it does not publish to external systems, place trades, move funds, accept credentials, or provide investment or credit advice.

## Run and validate

```powershell
npm ci
npm start
npm test
npm run check
npm run build
```

The server binds to `127.0.0.1:4173`. See the [architecture](docs/architecture.md) and [project overview](docs/index.html).
