import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp, createWorkflow, transitionWorkflow } from "../src/server.mjs";

test("workflow advances through portfolio operations in an immutable sequence", () => {
  const opened = createWorkflow({ workflowId: "sample-close", portfolioId: "sample-portfolio" });
  const reconciled = transitionWorkflow(opened, "reconcile_positions");
  const reviewed = transitionWorkflow(reconciled, "review_cash");
  assert.equal(opened.state, "awaiting_reconciliation");
  assert.equal(reviewed.state, "cash_reviewed");
  assert.deepEqual(reviewed.history.map((entry) => entry.sequence), [0, 1, 2]);
  assert.equal(reviewed.synthetic, true);
});

test("rejects out-of-order, unsupported, and extra-field inputs", () => {
  const workflow = createWorkflow({ workflowId: "sample-close", portfolioId: "sample-portfolio" });
  assert.throws(() => transitionWorkflow(workflow, "prepare_statement"), /not valid/);
  assert.throws(() => transitionWorkflow(workflow, "execute_trade"), /unsupported/);
  assert.throws(() => transitionWorkflow({ ...workflow, history: [] }, "reconcile_positions"), /history is inconsistent/);
  assert.throws(() => transitionWorkflow({
    ...workflow,
    history: [{ ...workflow.history[0], paymentCredential: "not-accepted" }]
  }, "reconcile_positions"), /history is inconsistent/);
  assert.throws(() => createWorkflow({
    workflowId: "sample-close",
    portfolioId: "sample-portfolio",
    credentials: "not-accepted"
  }), /only workflowId and portfolioId/);
});

test("HTTP API persists state only in memory and rejects repeated opens", async (t) => {
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const open = await fetch(`${baseUrl}/workflows`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workflowId: "sample-close", portfolioId: "sample-portfolio" })
  });
  assert.equal(open.status, 201);
  const duplicate = await fetch(`${baseUrl}/workflows`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workflowId: "sample-close", portfolioId: "sample-portfolio" })
  });
  assert.equal(duplicate.status, 409);
  const transitioned = await fetch(`${baseUrl}/workflows/sample-close/transitions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "reconcile_positions" })
  });
  assert.equal(transitioned.status, 200);
  assert.equal((await transitioned.json()).state, "positions_reconciled");
});
