# Architecture

## Statement-close workflow

`createWorkflow` validates the exact ID schema and returns a synthetic workflow in `awaiting_reconciliation`. `transitionWorkflow` accepts only four actions, each valid from one specific prior state. A successful transition returns a new object with a copied history and a deterministic sequence number; invalid transitions leave the original object unchanged.

## HTTP service

- `POST /workflows` opens a unique in-memory workflow.
- `GET /workflows/{id}` reads its current state.
- `POST /workflows/{id}/transitions` advances it with a single documented action.
- `GET /health` reports liveness.

The workflow tracks operational progress only. It has no persistence, external statement publication, trading, payment, credential, or investment-advice integration.
