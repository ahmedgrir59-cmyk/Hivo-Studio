import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { LlmProvider, LlmRequest } from "../llm/LlmProvider.js";
import { RecursiveSwarmOrchestrator } from "../orchestration/RecursiveSwarmOrchestrator.js";
import type { RecursiveSwarmNode } from "../orchestration/RecursiveSwarmModels.js";

type TaskFixture = {
  id: string;
  title: string;
  taskPrompt: string;
  dependencies: string[];
};

const prerequisite: TaskFixture = {
  id: "inspect-server",
  title: "Inspect prerequisite server",
  taskPrompt: "Inspect the server interface and record the findings for its consumers.",
  dependencies: []
};
const dependent: TaskFixture = {
  id: "validate-integration",
  title: "Validate dependent integration",
  taskPrompt: "Validate integration using the prerequisite server interface findings.",
  dependencies: ["inspect-server"]
};
const transitive: TaskFixture = {
  id: "verify-report",
  title: "Verify final integration report",
  taskPrompt: "Verify the final report using the completed dependent integration findings.",
  dependencies: ["validate-integration"]
};
const independent: TaskFixture = {
  id: "inspect-docs",
  title: "Inspect independent documentation",
  taskPrompt: "Inspect documentation independently of the server integration findings.",
  dependencies: []
};
const goal = "Inspect the server interface, validate its integration and review the independent documentation.";

async function runFixture(input: {
  tasks: TaskFixture[];
  prerequisiteStatus: "blocked" | "failed" | "succeeded";
}) {
  const workspace = mkdtempSync(path.join(os.tmpdir(), "hivo-dependency-failure-"));
  const goalChecks: string[] = [];
  const workerTasks: string[] = [];
  const statusEvents: Array<{ name: string; status: RecursiveSwarmNode["status"] }> = [];
  const provider: LlmProvider = {
    async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
      const schemaName = (schema as { name?: string }).name;
      if (schemaName === "expanded_goal_spec") {
        return {
          isAlreadyDetailed: true,
          expandedGoal: goal,
          requirements: [goal],
          acceptanceCriteria: ["Inspection and validation findings are recorded."],
          deliverableContract: "Evidence reports for the requested inspections and validation.",
          constraints: [], nonGoals: [], qualityBar: []
        } as T;
      }
      if (schemaName === "goal_check") {
        const agentName = /CURRENT TASK \(for agent "([^"]+)"\)/.exec(request.userPrompt)?.[1] ?? "";
        goalChecks.push(agentName);
        const blocked = (input.prerequisiteStatus === "blocked" && agentName === prerequisite.title)
          || (input.prerequisiteStatus === "failed" && agentName.startsWith("Inspect nested source"));
        return {
          aligned: !blocked,
          status: blocked ? "major_drift" : "aligned",
          findings: blocked ? ["Scripted prerequisite failure for the scheduler regression."] : [],
          warnings: []
        } as T;
      }
      if (schemaName === "atomicity_assessment") {
        const split = request.userPrompt.includes("DEPTH: 0")
          || (input.prerequisiteStatus === "failed"
            && request.userPrompt.includes("DEPTH: 1")
            && request.userPrompt.includes(prerequisite.taskPrompt));
        return {
          isAtomic: !split,
          score: split ? 6 : 2,
          rationale: split ? "Separate the fixture inspection deliverables." : "One inspection deliverable.",
          failures: split ? ["MULTIPLE_STEPS"] : []
        } as T;
      }
      if (schemaName === "split_result") {
        const nested = request.userPrompt.includes(prerequisite.taskPrompt);
        const tasks = nested ? [
          { id: "source-one", title: "Inspect nested source one", taskPrompt: "Inspect the first source interface for the parent prerequisite report.", dependencies: [] },
          { id: "source-two", title: "Inspect nested source two", taskPrompt: "Inspect the second source interface for the parent prerequisite report.", dependencies: [] }
        ] : input.tasks;
        return {
          shouldSplit: true,
          desiredChildCount: tasks.length,
          rationale: "Inspect before dependent validation; independent work has no prerequisite.",
          subTasks: tasks.map((task) => ({
            ...task,
            expectedOutput: "An evidence report with the requested inspection findings.",
            responsibility: "INSPECT",
            canWrite: false
          }))
        } as T;
      }
      if (schemaName === "structured_node_output") {
        workerTasks.push(request.userPrompt);
        return {
          kind: "evidence_report",
          findings: ["The scripted inspection produced its requested findings."],
          files: [], symbols: [], evidence_refs: [], unknowns: [], confidence: 0.9
        } as T;
      }
      throw new Error(`Unexpected dependency fixture schema: ${schemaName}`);
    },
    async generateText(): Promise<string> {
      return "Collected the scripted child findings without claiming any workspace changes.";
    }
  };
  try {
    const result = await new RecursiveSwarmOrchestrator({
      provider,
      workspacePath: workspace,
      options: {
        maxDepth: 3,
        maxAgents: 20,
        softMaxAgents: 16,
        maxChildrenPerParent: 4,
        enableParallelExecution: false,
        enableErrorRecovery: false,
        enableGoalKeeper: true
      },
      onNodeStatusChanged: (node) => { statusEvents.push({ name: node.name, status: node.status }); }
    }).run(goal, "dependency-regression");
    const child = (name: string) => {
      const node = Object.values(result.tree.nodes).find((entry) => entry.name === name);
      assert.ok(node, `The fixture must produce child "${name}"`);
      return node;
    };
    return { result, child, goalChecks, workerTasks, statusEvents };
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

test("a blocked named prerequisite blocks its dependent before provider work", async () => {
  const run = await runFixture({ tasks: [prerequisite, dependent], prerequisiteStatus: "blocked" });
  assert.equal(run.child(prerequisite.title).status, "blocked");
  assert.equal(run.goalChecks.includes(dependent.title), false, "A blocked prerequisite must prevent the dependent goal check");
  assert.equal(run.child(dependent.title).status, "blocked");
  assert.match(run.child(dependent.title).errorSummary ?? "", /prerequisite.*blocked/i);
  assert.equal(run.workerTasks.length, 0);
  assert.ok(run.statusEvents.some((event) => event.name === dependent.title && event.status === "blocked"));
});

test("a failed numeric prerequisite blocks its dependent before provider work", async () => {
  const run = await runFixture({
    tasks: [prerequisite, { ...dependent, dependencies: ["0"] }],
    prerequisiteStatus: "failed"
  });
  assert.equal(run.child(prerequisite.title).status, "failed");
  assert.equal(run.goalChecks.includes(dependent.title), false, "A failed prerequisite must prevent the dependent goal check");
  assert.equal(run.child(dependent.title).status, "blocked");
  assert.match(run.child(dependent.title).errorSummary ?? "", /prerequisite.*failed/i);
  assert.equal(run.workerTasks.length, 0);
});

test("a blocked prerequisite also blocks transitive dependents without provider work", async () => {
  const run = await runFixture({ tasks: [prerequisite, dependent, transitive], prerequisiteStatus: "blocked" });
  assert.equal(run.goalChecks.includes(transitive.title), false, "Transitive dependents must not call the provider");
  assert.equal(run.child(dependent.title).status, "blocked");
  assert.equal(run.child(transitive.title).status, "blocked");
  assert.match(run.child(transitive.title).errorSummary ?? "", /Validate dependent integration/);
  assert.equal(run.workerTasks.length, 0);
});

test("a failed prerequisite does not block an independent sibling", async () => {
  const run = await runFixture({ tasks: [prerequisite, dependent, independent], prerequisiteStatus: "blocked" });
  assert.equal(run.child(dependent.title).status, "blocked");
  assert.equal(run.child(independent.title).status, "succeeded");
  assert.equal(run.child(independent.title).structuredOutput?.kind, "evidence_report");
  assert.ok(run.workerTasks.some((prompt) => prompt.includes(independent.taskPrompt)));
  assert.equal(run.result.tree.status, "failed", "Independent success must not hide the prerequisite failure");
});

test("successful prerequisites still allow the complete dependent chain", async () => {
  const run = await runFixture({ tasks: [prerequisite, dependent, transitive], prerequisiteStatus: "succeeded" });
  for (const name of [prerequisite.title, dependent.title, transitive.title]) {
    assert.equal(run.child(name).status, "succeeded");
    assert.equal(run.child(name).structuredOutput?.kind, "evidence_report");
  }
  assert.equal(run.workerTasks.length, 3);
  assert.ok(run.goalChecks.indexOf(prerequisite.title) < run.goalChecks.indexOf(dependent.title));
  assert.ok(run.goalChecks.indexOf(dependent.title) < run.goalChecks.indexOf(transitive.title));
  assert.equal(run.result.tree.status, "succeeded");
});
