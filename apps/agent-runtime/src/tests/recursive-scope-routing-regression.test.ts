import assert from "node:assert/strict";
import test from "node:test";
import type { AgentRuntimeSession, ProjectMap } from "@hivo/protocol";
import type { LlmProvider, LlmRequest } from "../llm/LlmProvider.js";
import { GoalKeeperAgent } from "../orchestration/GoalKeeperAgent.js";
import { RecursiveTaskSplitter } from "../orchestration/RecursiveTaskSplitter.js";
import { createGoalEnvelope, createWorkerExecutionContract, DEFAULT_RECURSIVE_SWARM_OPTIONS, RECURSIVE_SWARM_SCHEMA_VERSION, type RecursiveSwarmNode } from "../orchestration/RecursiveSwarmModels.js";
import { RuntimeOrchestrationDispatchService } from "../runtime/RuntimeOrchestrationDispatchService.js";
import type { ConversationUnderstanding } from "../runtime/ConversationUnderstanding.js";

const goal = "Create a small Python application with two requested files and an Arabic greeting.";
function child(): RecursiveSwarmNode {
  const local = "Write the dependency manifest for the requested application.";
  return {
    schema_version: RECURSIVE_SWARM_SCHEMA_VERSION, id: "child", parentId: "root", runId: "run", kind: "task_agent", status: "created", name: "Manifest", role: "worker", depth: 1,
    taskPrompt: `Execute this recursive child task without losing the original request.\nORIGINAL GOAL: ${goal}\nCHILD TASK:\n${local}\nEXPECTED OUTPUT:\nManifest`,
    goalEnvelope: createGoalEnvelope({ originalGoal: goal, localTask: local, workspaceIdentity: "test" }),
    contract: createWorkerExecutionContract({ nodeId: "child", parentId: "root", localObjective: local, originalGoal: goal, title: "Manifest", expectedOutput: "Dependency manifest", isRootGoalImplementation: true, explicitResponsibility: "IMPLEMENT", canWrite: true }),
    goalChecks: [], steeringQueue: [], children: [], revision: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
}
function provider(answer: unknown, requests: LlmRequest[]): LlmProvider {
  return { async generateStructured<T>(request: LlmRequest): Promise<T> { requests.push(request); return answer as T; }, async generateText() { throw new Error("unexpected text call"); } };
}

test("simple execution mode is not overridden by the default recursive tree", async () => {
  const calls: string[] = [];
  const branch = (name: string) => async () => { calls.push(name); return { id: "s" } as AgentRuntimeSession; };
  const projectMap: ProjectMap = { stack: [], packageManagers: [], importantFiles: [], entryPoints: [], testCommands: [] };
  const result = await new RuntimeOrchestrationDispatchService().dispatch({ sessionId: "s", prompt: goal, projectMap, swarmMode: "recursive_tree", thinkFirst: false,
    modeResolution: { mode: "simple_mode", complexity: "low", directive: { thinkFirstRequested: false } },
    conversationUnderstanding: { intentDecision: { kind: "workspace_action" }, routeDecision: { route: "simple_run" } } as ConversationUnderstanding,
    branches: { simple: branch("simple"), recursiveSwarm: branch("recursive"), recursiveFactory: branch("factory"), providerBackedSwarm: branch("swarm") } });
  assert.equal(result.branch, "simple"); assert.deepEqual(calls, ["simple"]);
});
test("goal verification receives the local worker objective separately from the whole goal", async () => {
  const requests: LlmRequest[] = [];
  const node = child();
  const result = await new GoalKeeperAgent({ provider: provider({ aligned: true, status: "aligned", findings: [], warnings: [] }, requests) }).checkAlignment(node);
  assert.equal(result.aligned, true);
  assert.match(requests[0].userPrompt, /EXPECTED LOCAL DELIVERABLE:\nDependency manifest/);
  assert.match(requests[0].userPrompt, /CURRENT TASK \(for agent "Manifest"\):\nWrite the dependency manifest/);
  assert.doesNotMatch(requests[0].userPrompt, /Execute this recursive child task without losing/);
  assert.match(requests[0].systemPrompt, /not require a child to satisfy the entire root goal/i);
});
test("a contradictory provider alignment result fails closed", async () => {
  const result = await new GoalKeeperAgent({ provider: provider({ aligned: true, status: "major_drift", findings: ["conflicting constraints"], warnings: [] }, []) }).checkAlignment(child());
  assert.equal(result.aligned, false); assert.equal(result.status, "unknown");
});
test("a coherent major drift verdict still blocks", async () => {
  const result = await new GoalKeeperAgent({ provider: provider({ aligned: false, status: "major_drift", findings: ["conflicting constraints"], warnings: [] }, []) }).checkAlignment(child());
  assert.equal(result.aligned, false); assert.equal(result.status, "major_drift");
});
test("explicit no-split decision does not create children even when provider includes a suggested child", async () => {
  const requests: LlmRequest[] = [];
  const result = await new RecursiveTaskSplitter({ provider: provider({ shouldSplit: false, subTasks: [{title: "Unnecessary task", taskPrompt: "Repeat the existing task", expectedOutput: "Duplicated artifact", dependencies: []}], rationale: "Execute directly" }, requests) }).splitTask(child(), DEFAULT_RECURSIVE_SWARM_OPTIONS);
  assert.deepEqual(result.subTasks, []);
});
