import assert from "node:assert/strict";
import test from "node:test";
import { displayTasks, sessionIndicator, shouldOpenWorkbench, nextWorkbenchVisibility, readTheme } from "../src/app/studio/studio-state.ts";
import { describeCurrentStep } from "../src/app/activityStream.ts";
import type { AgentRuntimeSession } from "@hivo/protocol";

test("a completed display plan cannot override pending runtime tasks", () => {
  const tasks = displayTasks({ tasks: [{ id: "one", title: "Build page", status: "todo" }], plan: { steps: [{ id: "one", title: "Build page", status: "completed" }] } });
  assert.equal(tasks[0]?.status, "todo");
});

test("display-only plan steps do not become execution evidence", () => {
  assert.equal(displayTasks({ tasks: [], plan: { steps: [{ id: "one", title: "Build page", status: "completed" }] } })[0]?.status, "todo");
});

test("approval, completion and running have distinct honest indicators", () => {
  assert.equal(sessionIndicator("needs_approval"), "approval");
  assert.equal(sessionIndicator("completed"), "complete");
  assert.equal(sessionIndicator("running"), "working");
  assert.equal(sessionIndicator("restored"), "idle");
  assert.equal(sessionIndicator("failed_provider"), "failed");
});

test("workbench waits for completed runs with actual results", () => {
  assert.equal(shouldOpenWorkbench({ status: "running", lifecycleStage: "THINK", patchProposals: [], commandExecutions: [] }), false);
  assert.equal(shouldOpenWorkbench({ status: "running", lifecycleStage: "APPLY", patchProposals: [], commandExecutions: [] }), false);
  assert.equal(shouldOpenWorkbench({ status: "running", lifecycleStage: "APPLY", patchProposals: [{ id: "patch" }], commandExecutions: [] }), false);
  assert.equal(shouldOpenWorkbench({ status: "completed", lifecycleStage: "DONE", patchProposals: [{ id: "patch" }], commandExecutions: [] }), true);
});

test("manual hide survives runtime updates but a new run can auto-open", () => {
  assert.equal(nextWorkbenchVisibility({ sessionId: "one", handledSessionId: "one", visible: false, hasEvidence: true }), false);
  assert.equal(nextWorkbenchVisibility({ sessionId: "two", handledSessionId: "one", visible: false, hasEvidence: true }), true);
  assert.equal(nextWorkbenchVisibility({ sessionId: "two", handledSessionId: "one", visible: false, hasEvidence: false }), false);
});

test("theme reads known preferences and survives blocked storage", () => {
  assert.equal(readTheme({ getItem: () => "dark" }), "dark");
  assert.equal(readTheme({ getItem: () => "invalid" }), "light");
  assert.equal(readTheme({ getItem: () => { throw new Error("blocked"); } }), "light");
});

test("completed runtime status cannot hide a failed verification check", () => {
  const session = {
    status: "completed", progressEvents: [], commandExecutions: [],
    verificationResult: { status: "passed", checks: [{ name: "Pagination", status: "failed" }] }
  } as unknown as AgentRuntimeSession;
  const current = describeCurrentStep(session, "connected");
  assert.equal(current.status, "failed");
  assert.match(current.title, /checks failed/i);
});

test("completion without verification does not invent successful validation", () => {
  const session = { status: "completed", progressEvents: [], commandExecutions: [] } as unknown as AgentRuntimeSession;
  const current = describeCurrentStep(session, "connected");
  assert.doesNotMatch(current.summary, /completed successfully/i);
  assert.match(current.summary, /verification/i);
});
