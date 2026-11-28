import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { AgentRuntimeActivityProjection, AgentRuntimeSession, AgentRuntimeSwarmNode } from "@hivo/protocol";
import { ProviderTelemetryRecorder } from "../llm/ProviderTelemetry.js";
import { collectIntentsFromTree } from "../orchestration/RecursiveEditIntentBridge.js";
import type { RecursiveSwarmNode } from "../orchestration/RecursiveSwarmModels.js";
import { EventBus } from "../runtime/EventBus.js";
import { SessionManager } from "../runtime/SessionManager.js";
import { buildAgentRuntimeSwarmState } from "../runtime/SwarmSessionState.js";

test("a blocked recursive session survives bounded snapshot reload with measured telemetry and history", async () => {
  const fixture = await createFixture();
  try {
    const telemetry = new ProviderTelemetryRecorder({
      mode: "real_provider",
      providerConfig: {
        providerType: "ollama", providerName: "Ollama", baseUrl: "http://127.0.0.1:11434",
        selectedModel: "hydration-fixture", isValid: true
      },
      maxProviderCalls: 1
    });
    const request = { systemPrompt: "Local recorder fixture", userPrompt: "Record one completed operation." };
    await telemetry.measure("text", request, async () => "One local fixture operation completed.");
    await assert.rejects(
      telemetry.measure("text", request, async () => assert.fail("The exhausted budget must prevent this operation.")),
      /provider_budget_exhausted:model_calls:1/
    );
    await fixture.manager.addMessage(fixture.session.id, { role: "system", content: "Recursive run blocked by its call budget." });
    await fixture.manager.updateSession(fixture.session.id, (draft) => {
      draft.status = "blocked";
      draft.lifecycleStage = "BLOCKED";
      draft.providerTelemetry = telemetry.snapshot();
      draft.recursiveSwarmRunState = recursiveState(draft);
    });

    const saved = (JSON.parse(await readFile(path.join(fixture.storage, "sessions.json"), "utf8")) as {
      sessions: AgentRuntimeSession[];
    }).sessions[0]!;
    assert.equal((saved.recursiveSwarmRunState!.tree.nodes![0] as unknown as { __truncated?: boolean }).__truncated, true,
      "Use the actual bounded serializer, which replaces deeply nested display nodes with markers.");
    assert.equal((saved.recursiveSwarmRunState!.activityProjection!.durableRows[0] as unknown as { __truncated?: boolean }).__truncated, true);
    assert.equal(saved.providerTelemetry?.providerRequestCount, 1);
    const savedRawNodes = structuredClone(saved.recursiveSwarmRunState!.tree.rawNodes);

    const restoredManager = new SessionManager(fixture.storage, new EventBus(), { runtimeEventLoader: async () => [] });
    await restoredManager.load();
    const restored = restoredManager.getSession(fixture.session.id);
    assert.ok(restored, "Truncated display records must not cause SessionManager.load to discard the saved session.");
    assert.equal(restored.status, "blocked");
    assert.equal(restored.lifecycleStage, "BLOCKED");
    assert.equal(restored.taskState.restoreState?.disposition, "terminal");
    assert.equal(restored.providerTelemetry?.providerRequestCount, 1);
    assert.equal(restored.providerTelemetry?.providerResponseCount, 1);
    assert.equal(restored.providerTelemetry?.providerFailureCount, 1);
    assert.equal(restored.providerTelemetry?.modelName, "hydration-fixture");
    assert.match(restored.providerTelemetry?.lastError ?? "", /provider_budget_exhausted:model_calls:1/);
    assert.deepEqual(restored.messages.map((message) => message.content), [
      "Inspect the interface", "Recursive run blocked by its call budget."
    ]);
    assert.deepEqual(restored.recursiveSwarmRunState?.tree.nodes, []);
    assert.deepEqual(restored.recursiveSwarmRunState?.activityProjection?.durableRows, []);
    assert.deepEqual(restored.swarmState?.activityProjection?.durableRows, []);
    assert.ok(restored.swarmState?.nodes.some((node) => node.id === "recursive-swarm:hydration-run:root" && node.status === "failed"),
      "Retain the existing aggregate projection when individual display nodes are unavailable.");
    assert.deepEqual(restored.recursiveSwarmRunState?.tree.rawNodes, savedRawNodes,
      "Projection normalization must not manufacture executable node state.");
    assert.deepEqual(collectIntentsFromTree(restored.recursiveSwarmRunState!.tree.rawNodes as Record<string, Pick<RecursiveSwarmNode, "id" | "structuredOutput">>), {
      intents: [], generatedArtifacts: [], validationPlans: []
    });
    assert.equal(restored.recursiveSwarmRunState?.planState, undefined);
    assert.equal(restored.nextAction, undefined);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("recursive projection drops incomplete display records while preserving complete nodes and activity", async () => {
  const fixture = await createFixture();
  try {
    const state = recursiveState(fixture.session);
    const completeNode = state.tree.nodes![0]!;
    const completeRow = state.activityProjection!.durableRows[0]!;
    state.tree.nodes = [
      completeNode,
      { __truncated: true, kind: "object", keys: ["id", "ownedPaths"] } as unknown as AgentRuntimeSwarmNode,
      { ...completeNode, id: "missing-paths", ownedPaths: { __truncated: true } } as unknown as AgentRuntimeSwarmNode
    ];
    state.activityProjection!.durableRows = [
      completeRow,
      { __truncated: true, kind: "object", keys: ["id", "kind"] } as unknown as AgentRuntimeActivityProjection["durableRows"][number]
    ];
    const rawNodes = state.tree.rawNodes;
    fixture.session.recursiveSwarmRunState = state;
    fixture.session.swarmState!.activityProjection = structuredClone(state.activityProjection);

    const projection = buildAgentRuntimeSwarmState(fixture.session);
    assert.deepEqual(state.tree.nodes, [completeNode]);
    assert.equal(state.tree.nodes[0], completeNode, "Complete display records retain their original fields and identity.");
    assert.deepEqual(state.activityProjection?.durableRows, [completeRow]);
    assert.equal(state.activityProjection?.durableRows[0], completeRow);
    assert.deepEqual(projection.activityProjection?.durableRows, [completeRow]);
    assert.deepEqual(fixture.session.swarmState?.activityProjection?.durableRows, [completeRow]);
    assert.ok(projection.nodes.some((node) => node.id === completeNode.id && node.status === "blocked"));
    assert.equal(projection.nodes.some((node) => node.id === "missing-paths"), false);
    assert.equal(state.tree.rawNodes, rawNodes);
    assert.equal(state.tree.status, "failed");
    assert.equal(state.planState, undefined);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

async function createFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "hivo-recursive-hydration-"));
  const storage = path.join(root, "state");
  const manager = new SessionManager(storage, new EventBus(), { runtimeEventLoader: async () => [] });
  await manager.load();
  const session = await manager.createSession({ workspacePath: root, mode: "real_provider", userPrompt: "Inspect the interface" });
  return { root, storage, manager, session };
}

function recursiveState(session: AgentRuntimeSession): NonNullable<AgentRuntimeSession["recursiveSwarmRunState"]> {
  const updatedAt = "2026-11-25T10:00:00.000Z";
  const node: AgentRuntimeSwarmNode = {
    id: "recursive-root", kind: "coordinator", name: "Root Agent", role: "Swarm Root", status: "blocked",
    objective: session.userPrompt, ownedPaths: [], targetFiles: [], changedFiles: [], artifactRefs: [],
    workItemRefs: [], evidenceRefs: [], riskRefs: [], updatedAt
  };
  return {
    schemaVersion: 2, runId: "hydration-run", sessionId: session.id,
    goalEnvelope: {
      originalGoal: session.userPrompt, theme: "Interface inspection", constraints: [], nonGoals: [],
      acceptanceCriteria: [], workspaceIdentity: session.workspacePath, localTask: session.userPrompt, version: 1
    },
    activityProjection: {
      durableRows: [{
        id: "blocked-event", kind: "blocker", title: "Provider budget exhausted", summary: "The recursive run stopped.",
        status: "blocked", nodeId: node.id, createdAt: updatedAt
      }],
      ephemeralStatus: null,
      counters: { thoughts: 1, filesViewed: 0, commandsRun: 0, agentsActive: 0, agentsDone: 0, agentsFailed: 2 }
    },
    tree: {
      schemaVersion: 2, runId: "hydration-run", rootGoal: session.userPrompt, rootId: node.id, nodeCount: 2,
      depth: 1, status: "failed", createdAt: updatedAt, updatedAt,
      nodes: [node, { ...node, id: "recursive-child", parentId: node.id, kind: "worker", name: "Inspection worker" }],
      rawNodes: {
        [node.id]: { id: node.id, status: "blocked", structuredOutput: { kind: "evidence_report", findings: ["Partial inspection"], files: [], symbols: [], evidence_refs: [], unknowns: [], confidence: 0.5 } },
        "recursive-child": { id: "recursive-child", status: "blocked" }
      }
    },
    createdAt: updatedAt, updatedAt
  };
}
