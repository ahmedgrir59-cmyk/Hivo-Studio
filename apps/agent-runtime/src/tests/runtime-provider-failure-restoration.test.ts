import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { EventBus } from "../runtime/EventBus.js";
import { SessionManager } from "../runtime/SessionManager.js";

const statuses = [
  { status: "failed_provider", disposition: "terminal" },
  { status: "failed", disposition: "terminal" },
  { status: "blocked", disposition: "terminal" },
  { status: "completed", disposition: "terminal" },
  { status: "needs_approval", disposition: "resumable" },
  { status: "running", disposition: "resumable" }
] as const;

for (const { status, disposition } of statuses) {
  test(`restored ${status} session is classified ${disposition} without changing its authoritative status`, async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "hivo-restore-terminal-"));
    const loadOptions = { runtimeEventLoader: async () => [] };
    try {
      const first = new SessionManager(root, new EventBus(), loadOptions);
      await first.load();
      const created = await first.createSession({ workspacePath: root, mode: "real_provider", userPrompt: "Explain the project" });
      await first.updateSession(created.id, session => {
        session.status = status;
        session.lifecycleStage = status === "completed" ? "DONE" : status === "failed_provider" || status === "failed" ? "FAILED" : "BLOCKED";
      });
      const second = new SessionManager(root, new EventBus(), loadOptions);
      await second.load();
      const restored = second.getSession(created.id);
      assert.ok(restored);
      assert.equal(restored.status, status);
      assert.equal(restored.taskState.restoreState?.disposition, disposition);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}
