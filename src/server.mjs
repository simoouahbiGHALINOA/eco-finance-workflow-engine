import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";

const port = Number(process.env.PORT ?? 4173);
const MAX_BODY_BYTES = 8_192;
const TRANSITIONS = {
  reconcile_positions: ["awaiting_reconciliation", "positions_reconciled"],
  review_cash: ["positions_reconciled", "cash_reviewed"],
  prepare_statement: ["cash_reviewed", "statement_ready"],
  archive_statement: ["statement_ready", "archived"]
};

function requireIdentifier(value, name) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100) {
    throw new TypeError(`${name} must be a non-empty string of at most 100 characters`);
  }
  return value.trim();
}

export function createWorkflow(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).sort().join(",") !== "portfolioId,workflowId") {
    throw new TypeError("workflow input must contain only workflowId and portfolioId");
  }
  return {
    synthetic: true,
    workflowId: requireIdentifier(input.workflowId, "workflowId"),
    portfolioId: requireIdentifier(input.portfolioId, "portfolioId"),
    state: "awaiting_reconciliation",
    history: [{ sequence: 0, action: "opened", state: "awaiting_reconciliation" }]
  };
}

export function transitionWorkflow(workflow, action) {
  if (!workflow || typeof workflow !== "object" || !Array.isArray(workflow.history)) {
    throw new TypeError("workflow state is invalid");
  }
  if (!isValidWorkflow(workflow)) throw new TypeError("workflow history is inconsistent");
  const transition = typeof action === "string" && Object.hasOwn(TRANSITIONS, action)
    ? TRANSITIONS[action]
    : undefined;
  if (!transition) throw new TypeError("unsupported portfolio operations workflow action");
  const [expectedState, nextState] = transition;
  if (workflow.state !== expectedState) {
    throw new RangeError(`action ${action} is not valid while workflow is ${workflow.state}`);
  }
  const history = workflow.history.map((entry) => ({ ...entry }));
  history.push({ sequence: history.length, action, state: nextState });
  return { ...workflow, state: nextState, history };
}

function isValidWorkflow(workflow) {
  if (workflow.synthetic !== true || typeof workflow.workflowId !== "string" ||
      typeof workflow.portfolioId !== "string" ||
      !workflow.workflowId.trim() || workflow.workflowId.length > 100 ||
      !workflow.portfolioId.trim() || workflow.portfolioId.length > 100 ||
      workflow.history.length === 0 || workflow.history.length > 5) {
    return false;
  }
  let state = "awaiting_reconciliation";
  for (let index = 0; index < workflow.history.length; index += 1) {
    const entry = workflow.history[index];
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        Object.keys(entry).sort().join(",") !== "action,sequence,state" ||
        entry.sequence !== index) return false;
    if (index === 0) {
      if (entry.action !== "opened" || entry.state !== state) return false;
      continue;
    }
    const transition = typeof entry.action === "string" && Object.hasOwn(TRANSITIONS, entry.action)
      ? TRANSITIONS[entry.action]
      : undefined;
    if (!transition || transition[0] !== state || transition[1] !== entry.state) return false;
    state = transition[1];
  }
  return workflow.state === state;
}

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let text = "";
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new RangeError("request body is too large");
    text += chunk;
  }
  return JSON.parse(text);
}

export function createApp() {
  const workflows = new Map();
  return createServer(async (request, response) => {
    try {
      if (request.method === "GET" && request.url === "/health") {
        return send(response, 200, { status: "ok", service: "eco-finance-workflow-engine" });
      }
      if (request.method === "POST" && request.url === "/workflows") {
        const workflow = createWorkflow(await readJson(request));
        if (workflows.has(workflow.workflowId)) return send(response, 409, { error: "workflowId already exists" });
        workflows.set(workflow.workflowId, workflow);
        return send(response, 201, workflow);
      }
      const match = request.url?.match(/^\/workflows\/([^/]+)(?:\/transitions)?$/);
      if (!match) return send(response, 404, { error: "not found" });
      const workflowId = decodeURIComponent(match[1]);
      const workflow = workflows.get(workflowId);
      if (!workflow) return send(response, 404, { error: "workflow not found" });
      if (request.method === "GET" && !request.url.endsWith("/transitions")) {
        return send(response, 200, workflow);
      }
      if (request.method === "POST" && request.url.endsWith("/transitions")) {
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            Object.keys(body).join(",") !== "action") {
          throw new TypeError("transition input must contain only action");
        }
        const updated = transitionWorkflow(workflow, body.action);
        workflows.set(workflowId, updated);
        return send(response, 200, updated);
      }
      send(response, 404, { error: "not found" });
    } catch (error) {
      const status = error instanceof RangeError ? 409 : 400;
      send(response, status, { error: error instanceof Error ? error.message : "invalid request" });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  createApp().listen(port, "127.0.0.1", () => console.log(`eco-finance-workflow-engine listening on http://127.0.0.1:${port}`));
}
