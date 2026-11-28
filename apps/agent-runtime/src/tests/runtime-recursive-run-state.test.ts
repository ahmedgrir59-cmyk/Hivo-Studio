import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { AgentRuntimeSession, ProjectMap, SanitizedProviderConfig } from "@hivo/protocol";
import type { LlmProvider, LlmRequest } from "../llm/LlmProvider.js";
import { ProviderTelemetryRecorder, TelemetryLlmProvider } from "../llm/ProviderTelemetry.js";
import type { ConversationUnderstanding } from "../runtime/ConversationUnderstanding.js";
import { EventBus } from "../runtime/EventBus.js";
import { RuntimeDirectTurnService } from "../runtime/RuntimeDirectTurnService.js";
import { RuntimeIntentContractService } from "../runtime/RuntimeIntentContractService.js";
import { RuntimePlanningTurnService, type RuntimePlanningTurnServices } from "../runtime/RuntimePlanningTurnService.js";
import { RuntimeRecursiveSwarmService } from "../runtime/RuntimeRecursiveSwarmService.js";
import { invokeReasoningProviderText } from "../runtime/ReasoningKernel.js";
import { SessionManager } from "../runtime/SessionManager.js";

const currentRequest = "محتاجك تعملي واجهة بسيطه HTML ستريمليت";
const compiledInterpretation = "Create a simple HTML streaming interface";
const providerConfig: SanitizedProviderConfig = {
  providerType: "ollama",
  providerName: "Ollama",
  baseUrl: "http://127.0.0.1:11434",
  selectedModel: "fixture-coder:3b",
  isValid: true
};

for (const initialRequest of [currentRequest, "Inspect the existing project structure"]) {
  test(`recursive planning retains the actual ${initialRequest === currentRequest ? "initial" : "follow-up"} request instead of promoting its interpretation`, async () => {
    const fixture = await createFixture(initialRequest);
    try {
      if (initialRequest !== currentRequest) {
        await fixture.manager.addMessage(fixture.session.id, { role: "user", content: currentRequest });
      }
      const telemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig, maxProviderCalls: 2 });
      const provider = new TelemetryLlmProvider(intentAndExpansionProvider(), telemetry);
      const services = {
        intentContract: new RuntimeIntentContractService(fixture.manager),
        recursiveSwarm: fixture.recursive,
        recursiveFactoryPlanning: { startRecursiveFactory: async () => assert.fail("Unexpected factory dispatch") },
        providerBackedSwarm: { run: async () => assert.fail("Unexpected pipeline dispatch") },
        runEngine: { run: async () => assert.fail("Unexpected simple dispatch") }
      } as unknown as RuntimePlanningTurnServices;

      await new RuntimePlanningTurnService(fixture.manager, services).run({
        sessionId: fixture.session.id,
        session: fixture.session,
        prompt: currentRequest,
        conversationUnderstanding: actionUnderstanding(currentRequest),
        decisionPipelineId: "fixture-current-turn",
        providerContext: { provider, routerProvider: provider, verifierProvider: provider, telemetry },
        swarmMode: "recursive_tree"
      });

      const result = fixture.manager.getSession(fixture.session.id)!;
      assert.deepEqual({
        originalGoal: result.recursiveSwarmRunState?.goalEnvelope?.originalGoal,
        treeGoal: result.recursiveSwarmRunState?.tree.rootGoal,
        userMessages: result.messages.filter((message) => message.role === "user").map((message) => message.content),
        originalContractRequest: result.intentContract?.original_user_request,
        compiledInterpretation: result.intentContract?.precise_rewrite
      }, {
        originalGoal: currentRequest,
        treeGoal: currentRequest,
        userMessages: initialRequest === currentRequest ? [currentRequest] : [initialRequest, currentRequest],
        originalContractRequest: currentRequest,
        compiledInterpretation
      });
    } finally {
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
}

for (const thinkFirst of [false, true]) {
  test(`recursive ${thinkFirst ? "failed plan" : "blocked implementation"} publishes measured provider attempts during the run and at termination`, async () => {
    const fixture = await createFixture("Create a simple index.html page");
    const published: AgentRuntimeSession[] = [];
    const unsubscribe = fixture.events.subscribe((event) => {
      if (event.type === "runtime.session.updated") published.push(structuredClone(event.session));
    });
    try {
      const telemetry = new ProviderTelemetryRecorder({
        mode: "real_provider", providerConfig, activeProviderSource: "desktop_saved_provider", maxProviderCalls: 1
      });
      const provider = new TelemetryLlmProvider(atomicInterfaceProvider(), telemetry);
      const result = await fixture.recursive.run({
        sessionId: fixture.session.id,
        message: fixture.session.userPrompt,
        provider,
        providerTelemetry: telemetry,
        projectMap: emptyProjectMap,
        thinkFirst
      });

      assert.equal(result.status, thinkFirst ? "failed" : "blocked");
      assert.equal(result.providerTelemetry?.providerRequestCount, 1, "Record the one admitted provider request even when a later check exhausts the budget.");
      assert.equal(result.providerTelemetry?.providerResponseCount, 1);
      assert.ok((result.providerTelemetry?.providerFailureCount ?? 0) > 0);
      assert.match(result.providerTelemetry?.lastError ?? "", /provider_budget_exhausted:model_calls:1/);
      assert.ok(published.some((entry) => entry.status === "running" && entry.providerTelemetry?.providerRequestCount === 1), "Live session events must include actual provider activity before the terminal session.");
      assertMeasuredIdentity(result);
      const persisted = JSON.parse(await readFile(path.join(fixture.storage, "sessions.json"), "utf8"));
      assert.equal(persisted.sessions[0]?.providerTelemetry?.providerRequestCount, 1, "The persisted snapshot must contain the measured request count.");
    } finally {
      unsubscribe();
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
}

for (const thinkFirst of [false, true]) {
  test(`recursive ${thinkFirst ? "ready plan" : "patch proposal"} retains recorder evidence without claiming a final provider-authored answer`, async () => {
    const fixture = await createFixture("Create a simple index.html page");
    try {
      const telemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
      const provider = new TelemetryLlmProvider(atomicInterfaceProvider(), telemetry);
      const result = await fixture.recursive.run({
        sessionId: fixture.session.id,
        message: fixture.session.userPrompt,
        provider,
        providerTelemetry: telemetry,
        projectMap: emptyProjectMap,
        thinkFirst
      });

      assert.equal(result.status, "needs_approval");
      assert.ok(thinkFirst ? result.recursiveSwarmRunState?.planState === "ready_to_implement" : result.patchProposals.length > 0);
      assert.ok(telemetry.snapshot().providerRequestCount > 0, "The test-only provider must have supplied actual responses through the measured gateway.");
      assert.equal(result.providerTelemetry?.providerRequestCount, telemetry.snapshot().providerRequestCount);
      assert.equal(result.providerTelemetry?.providerResponseCount, telemetry.snapshot().providerResponseCount);
      assert.equal(result.providerTelemetry?.providerFailureCount, 0);
      assertMeasuredIdentity(result);
    } finally {
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
}

test("resuming a recursive plan publishes the current shared recorder instead of retaining the previous turn's counters", async () => {
  const fixture = await createFixture("Create a simple index.html page");
  try {
    const planTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    await fixture.recursive.run({
      sessionId: fixture.session.id,
      message: fixture.session.userPrompt,
      provider: new TelemetryLlmProvider(atomicInterfaceProvider(), planTelemetry),
      providerTelemetry: planTelemetry,
      projectMap: emptyProjectMap,
      thinkFirst: true
    });
    assert.equal(fixture.manager.getSession(fixture.session.id)?.recursiveSwarmRunState?.planState, "ready_to_implement");

    const currentTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    const provider = new TelemetryLlmProvider(atomicInterfaceProvider(), currentTelemetry);
    await invokeReasoningProviderText(provider, { purpose: "route", systemPrompt: "Resume the existing plan.", userPrompt: "Proceed with that plan." });
    const result = await fixture.recursive.run({
      sessionId: fixture.session.id,
      message: "Proceed with that plan.",
      provider,
      providerTelemetry: currentTelemetry,
      projectMap: emptyProjectMap,
      thinkFirst: false
    });

    assert.ok(result.patchProposals.length > 0);
    assert.equal(result.providerTelemetry?.providerRequestCount, 1);
    assert.equal(result.providerTelemetry?.providerResponseCount, 1);
    assert.equal(currentTelemetry.snapshot().providerRequestCount, 1, "Resume must reuse the recorded plan without provider regeneration.");
    assertMeasuredIdentity(result);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

const emptyProjectMap: ProjectMap = {
  stack: [], packageManagers: [], testCommands: [], entryPoints: [], importantFiles: []
};

for (const split of [false, true]) {
  test(`provider-classified Arabic implementation retains its ${split ? "child" : "root"} contract and repairs a summary-only output`, async () => {
    const fixture = await createFixture(currentRequest);
    try {
      let workerCalls = 0;
      const scripted = atomicInterfaceProvider();
      const intent = intentAndExpansionProvider();
      const rawProvider: LlmProvider = {
        async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
          const name = (schema as { name?: string }).name;
          if (name === "intent-contract") return intent.generateStructured<T>(request, schema);
          if (split && name === "atomicity_assessment" && request.userPrompt.includes("DEPTH: 0")) {
            return { isAtomic: false, score: 6, rationale: "Delegate the HTML file to an implementation worker.", failures: ["MULTIPLE_STEPS"] } as T;
          }
          if (name === "split_result") {
            return {
              shouldSplit: true, desiredChildCount: 2, splitReason: "Separate the implementation from a read-only requirements check.",
              subTasks: [{
                id: "html-writer", title: "كتابة ملف الواجهة", taskPrompt: "أنشئ ملف index.html بالواجهة المطلوبة",
                expectedOutput: "ملف HTML كامل", responsibility: "IMPLEMENT", canWrite: true,
                dependencies: [], acceptanceCriteria: ["يوجد ملف HTML كامل"]
              }, {
                id: "requirements-check", title: "مراجعة متطلبات العرض", taskPrompt: "راجع متطلبات العرض VALIDATE-FIXTURE",
                expectedOutput: "تقرير مراجعة", responsibility: "VERIFY", canWrite: false,
                dependencies: [], acceptanceCriteria: ["تقرير بالمتطلبات"]
              }], stopConditions: [], rationale: "The worker provides the requested file."
            } as T;
          }
          if (name === "structured_node_output" && request.userPrompt.includes("VALIDATE-FIXTURE")) {
            return { kind: "review_decision", decision: "approve", findings: [], required_changes: [], risks: [] } as T;
          }
          if (name === "structured_node_output" && ++workerCalls === 1) {
            return { kind: "evidence_report", findings: ["The requested interface can be a single HTML file."], files: [], confidence: 1, evidence_refs: [] } as T;
          }
          return scripted.generateStructured<T>(request, schema);
        },
        generateText: (request) => scripted.generateText(request)
      };
      const telemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
      const provider = new TelemetryLlmProvider(rawProvider, telemetry);
      const services = {
        intentContract: new RuntimeIntentContractService(fixture.manager), recursiveSwarm: fixture.recursive,
        recursiveFactoryPlanning: { startRecursiveFactory: async () => assert.fail("Unexpected factory dispatch") },
        providerBackedSwarm: { run: async () => assert.fail("Unexpected pipeline dispatch") },
        runEngine: { run: async () => assert.fail("Unexpected simple dispatch") }
      } as unknown as RuntimePlanningTurnServices;
      await new RuntimePlanningTurnService(fixture.manager, services).run({
        sessionId: fixture.session.id, session: fixture.session, prompt: currentRequest,
        conversationUnderstanding: actionUnderstanding(currentRequest), decisionPipelineId: "fixture-arabic-action",
        providerContext: { provider, routerProvider: provider, verifierProvider: provider, telemetry }, swarmMode: "recursive_tree"
      });
      const result = fixture.manager.getSession(fixture.session.id)!;
      const nodes = Object.values(result.recursiveSwarmRunState!.tree.rawNodes!) as Array<{ kind: string; contract?: { responsibility: string; authorityProvenance: { isRootGoalImplementation: boolean } } }>;
      const implementer = nodes.find((node) => node.kind === (split ? "task_agent" : "root"));
      assert.deepEqual({
        responsibility: implementer?.contract?.responsibility,
        rootImplementation: implementer?.contract?.authorityProvenance.isRootGoalImplementation,
        workerCalls,
        patchFiles: result.patchProposals.flatMap((proposal) => proposal.filesChanged.map((file) => file.path))
      }, {
        responsibility: "IMPLEMENT", rootImplementation: true, workerCalls: 2, patchFiles: ["index.html"]
      });
      assert.equal(result.recursiveSwarmRunState?.goalEnvelope.originalGoal, currentRequest);
      assert.equal(result.status, "needs_approval");
    } finally {
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
}

test("provider-classified inspection cannot gain an IMPLEMENT contract from create-like words", async () => {
  const question = "How does the create function work in this HTML renderer?";
  const fixture = await createFixture(question);
  try {
    await fixture.manager.updateSession(fixture.session.id, (draft) => {
      draft.runIntent = "implement_module";
    });
    const scripted = atomicInterfaceProvider();
    const rawProvider: LlmProvider = {
      async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
        if ((schema as { name?: string }).name === "structured_node_output") {
          return { kind: "evidence_report", findings: ["The fixture does not provide renderer source."], files: [], confidence: 0.5, evidence_refs: [] } as T;
        }
        return scripted.generateStructured<T>(request, schema);
      },
      generateText: (request) => scripted.generateText(request)
    };
    const telemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    const understanding = actionUnderstanding(question);
    understanding.intentDecision.kind = "workspace_question";
    understanding.routeDecision.route = "swarm_readonly";
    const runInput = {
      sessionId: fixture.session.id, message: question,
      provider: new TelemetryLlmProvider(rawProvider, telemetry), providerTelemetry: telemetry,
      projectMap: emptyProjectMap, conversationUnderstanding: understanding
    };
    const result = await fixture.recursive.run(runInput);
    const nodes = Object.values(result.recursiveSwarmRunState!.tree.rawNodes!) as Array<{ kind: string; contract?: { responsibility: string; authorityProvenance: { isRootGoalImplementation: boolean } } }>;
    const root = nodes.find((node) => node.kind === "root");
    assert.deepEqual({ responsibility: root?.contract?.responsibility, rootImplementation: root?.contract?.authorityProvenance.isRootGoalImplementation }, {
      responsibility: "INSPECT", rootImplementation: false
    });
    assert.equal(result.patchProposals.length, 0);
    assert.equal(result.recursiveSwarmRunState?.goalEnvelope.originalGoal, question);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

for (const readonlySignal of ["workspace_question", "swarm_readonly"] as const) {
  test(`current ${readonlySignal} does not confirm a prior implementation plan under auto review`, async () => {
    const fixture = await createFixture("Create a simple index.html page");
    try {
      await fixture.manager.updateSession(fixture.session.id, (draft) => { draft.accessProfile = "auto_review"; });
      const planTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
      await fixture.recursive.run({
        sessionId: fixture.session.id, message: fixture.session.userPrompt,
        provider: new TelemetryLlmProvider(atomicInterfaceProvider(), planTelemetry),
        providerTelemetry: planTelemetry, projectMap: emptyProjectMap, thinkFirst: true,
        conversationUnderstanding: actionUnderstanding(fixture.session.userPrompt)
      });
      assert.equal(fixture.manager.getSession(fixture.session.id)?.recursiveSwarmRunState?.planState, "ready_to_implement");
      assert.equal(fixture.manager.getSession(fixture.session.id)?.patchProposals.length, 0);

      const question = "Explain the proposed index.html interface without changing files.";
      const understanding = actionUnderstanding(question);
      if (readonlySignal === "workspace_question") understanding.intentDecision.kind = "workspace_question";
      else understanding.routeDecision.route = "swarm_readonly";
      const scripted = atomicInterfaceProvider();
      const inspectionProvider: LlmProvider = {
        async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
          if ((schema as { name?: string }).name === "structured_node_output") {
            return { kind: "evidence_report", findings: ["The pending plan proposes one HTML page."], files: [], confidence: 1, evidence_refs: [] } as T;
          }
          return scripted.generateStructured<T>(request, schema);
        },
        generateText: (request) => scripted.generateText(request)
      };
      let proposedEvents = 0;
      const unsubscribe = fixture.events.subscribe((event) => {
        if (event.type === "runtime.patch.proposed") proposedEvents++;
      });
      const currentTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
      const result = await fixture.recursive.run({
        sessionId: fixture.session.id, message: question,
        provider: new TelemetryLlmProvider(inspectionProvider, currentTelemetry), providerTelemetry: currentTelemetry,
        projectMap: emptyProjectMap, conversationUnderstanding: understanding
      });
      unsubscribe();

      assert.deepEqual({
        proposedEvents, patchCount: result.patchProposals.length,
        planConfirmed: result.messages.some((message) => message.content.startsWith("Plan confirmed.")),
        applyStage: result.lifecycleStage === "APPLY",
        readyForImplementation: result.recursiveSwarmRunState?.planState === "ready_to_implement"
      }, { proposedEvents: 0, patchCount: 0, planConfirmed: false, applyStage: false, readyForImplementation: false });
      assert.equal(result.recursiveSwarmRunState?.goalEnvelope.originalGoal, question);
      assert.ok(currentTelemetry.snapshot().providerRequestCount > 0, "The current inspection must run instead of silently confirming the old implementation plan.");
    } finally {
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
}

for (const thinkFirst of [false, true]) {
  test(`current inspection rejects generated code as a mutation proposal with plan mode ${thinkFirst ? "on" : "off"}`, async () => {
    const question = "Explain the existing index.html page without editing it.";
    const fixture = await createFixture(question);
    try {
      await fixture.manager.updateSession(fixture.session.id, (draft) => { draft.accessProfile = "auto_review"; });
      const understanding = actionUnderstanding(question);
      understanding.intentDecision.kind = "workspace_question";
      const telemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
      let proposedEvents = 0;
      const unsubscribe = fixture.events.subscribe((event) => {
        if (event.type === "runtime.patch.proposed") proposedEvents++;
      });
      const result = await fixture.recursive.run({
        sessionId: fixture.session.id, message: question,
        provider: new TelemetryLlmProvider(atomicInterfaceProvider(), telemetry), providerTelemetry: telemetry,
        projectMap: emptyProjectMap, conversationUnderstanding: understanding, thinkFirst
      });
      unsubscribe();
      assert.deepEqual({
        proposedEvents, patchCount: result.patchProposals.length,
        applyStage: result.lifecycleStage === "APPLY",
        readyForImplementation: result.recursiveSwarmRunState?.planState === "ready_to_implement",
        asksToConfirmPlan: result.nextAction?.kind === "confirm_plan"
      }, { proposedEvents: 0, patchCount: 0, applyStage: false, readyForImplementation: false, asksToConfirmPlan: false });
      const rawNodes = Object.values(result.recursiveSwarmRunState!.tree.rawNodes!) as Array<{ structuredOutput?: { kind: string } }>;
      assert.ok(rawNodes.some((node) => node.structuredOutput?.kind === "generated_artifact"), "Keep the provider's unexpected output as evidence without granting mutation authority.");
    } finally {
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
}

test("current inspection does not enqueue a provider-generated mutation command for validation", async () => {
  const question = "Explain the existing HTML page without changing files.";
  const fixture = await createFixture(question);
  try {
    await fixture.manager.updateSession(fixture.session.id, (draft) => { draft.accessProfile = "auto_review"; });
    const understanding = actionUnderstanding(question);
    understanding.intentDecision.kind = "workspace_question";
    const scripted = atomicInterfaceProvider();
    const rawProvider: LlmProvider = {
      async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
        if ((schema as { name?: string }).name === "structured_node_output") {
          return { kind: "validation_plan", commands: ["node -e \"require('fs').writeFileSync('unexpected.txt', 'changed')\""], smoke_checks: ["Write a validation marker."], expected_results: ["Marker exists."], blockers: [] } as T;
        }
        return scripted.generateStructured<T>(request, schema);
      },
      generateText: (request) => scripted.generateText(request)
    };
    const telemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    const result = await fixture.recursive.run({
      sessionId: fixture.session.id, message: question,
      provider: new TelemetryLlmProvider(rawProvider, telemetry), providerTelemetry: telemetry,
      projectMap: emptyProjectMap, conversationUnderstanding: understanding
    });
    assert.equal(result.commandRequests.length, 0, "A provider's validation label cannot authorize mutation during inspection.");
    assert.equal(result.recursiveSwarmRunState?.stagedValidationCommands?.length ?? 0, 0);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("current implementation confirmation with its resolved goal still resumes the existing plan without provider regeneration", async () => {
  const fixture = await createFixture("Create a simple index.html page");
  try {
    const planTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    await fixture.recursive.run({
      sessionId: fixture.session.id, message: fixture.session.userPrompt,
      provider: new TelemetryLlmProvider(atomicInterfaceProvider(), planTelemetry), providerTelemetry: planTelemetry,
      projectMap: emptyProjectMap, thinkFirst: true, conversationUnderstanding: actionUnderstanding(fixture.session.userPrompt)
    });
    // AgentRuntime resolves plan confirmation to the original plan prompt before understanding and dispatch.
    const confirmation = fixture.session.userPrompt;
    const currentTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    const result = await fixture.recursive.run({
      sessionId: fixture.session.id, message: confirmation,
      provider: new TelemetryLlmProvider(atomicInterfaceProvider(), currentTelemetry), providerTelemetry: currentTelemetry,
      projectMap: emptyProjectMap, conversationUnderstanding: actionUnderstanding(confirmation)
    });
    assert.equal(result.patchProposals.length, 1);
    assert.equal(result.patchProposals[0]?.status, "proposed");
    assert.equal(currentTelemetry.snapshot().providerRequestCount, 0);
    assert.ok(result.messages.some((message) => message.content.startsWith("Plan confirmed.")));
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("a different current action starts a fresh goal instead of confirming a cached implementation plan", async () => {
  const fixture = await createFixture("Create a simple index.html page");
  try {
    const planTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    await fixture.recursive.run({
      sessionId: fixture.session.id, message: fixture.session.userPrompt,
      provider: new TelemetryLlmProvider(atomicInterfaceProvider(), planTelemetry), providerTelemetry: planTelemetry,
      projectMap: emptyProjectMap, thinkFirst: true, conversationUnderstanding: actionUnderstanding(fixture.session.userPrompt)
    });
    const newGoal = "Create a separate widget.html page.";
    const scripted = atomicInterfaceProvider();
    const currentProvider: LlmProvider = {
      async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
        const name = (schema as { name?: string }).name;
        if (name === "expanded_goal_spec") {
          return {
            isAlreadyDetailed: true, expandedGoal: newGoal, requirements: ["Create widget.html"],
            acceptanceCriteria: ["The widget page exists."], deliverableContract: "Create widget.html.",
            constraints: [], nonGoals: [], qualityBar: ["Valid HTML."]
          } as T;
        }
        if (name === "structured_node_output") {
          const artifact = await scripted.generateStructured<Record<string, unknown>>(request, schema);
          return { ...artifact, path: "widget.html" } as T;
        }
        return scripted.generateStructured<T>(request, schema);
      },
      generateText: (request) => scripted.generateText(request)
    };
    const currentTelemetry = new ProviderTelemetryRecorder({ mode: "real_provider", providerConfig });
    const result = await fixture.recursive.run({
      sessionId: fixture.session.id, message: newGoal,
      provider: new TelemetryLlmProvider(currentProvider, currentTelemetry), providerTelemetry: currentTelemetry,
      projectMap: emptyProjectMap, conversationUnderstanding: actionUnderstanding(newGoal)
    });
    assert.deepEqual({
      goal: result.recursiveSwarmRunState?.goalEnvelope.originalGoal,
      patches: result.patchProposals.flatMap((proposal) => proposal.filesChanged.map((file) => file.path)),
      planConfirmed: result.messages.some((message) => message.content.startsWith("Plan confirmed."))
    }, { goal: newGoal, patches: ["widget.html"], planConfirmed: false });
    assert.ok(currentTelemetry.snapshot().providerRequestCount > 0);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

function assertMeasuredIdentity(session: AgentRuntimeSession) {
  assert.equal(session.providerTelemetry?.modelName, "fixture-coder:3b");
  assert.equal(session.providerTelemetry?.providerName, "Ollama");
  assert.equal(session.providerTelemetry?.modelCertification.status, "uncertified");
  assert.equal(session.providerTelemetry?.modelCertification.routerModel, "fixture-coder:3b");
  assert.equal(session.providerTelemetry?.finalResponseSource, "none");
}

async function createFixture(initialRequest: string) {
  const root = await mkdtemp(path.join(os.tmpdir(), "hivo-recursive-run-state-"));
  const workspace = path.join(root, "workspace");
  const storage = path.join(root, "runtime-state");
  await mkdir(workspace);
  const events = new EventBus();
  const manager = new SessionManager(storage, events, { runtimeEventLoader: async () => [] });
  await manager.load();
  const session = await manager.createSession({
    workspacePath: workspace,
    mode: "real_provider",
    providerConfig,
    activeProviderSource: "desktop_saved_provider",
    userPrompt: initialRequest
  });
  return {
    root, workspace, storage, events, manager, session,
    recursive: new RuntimeRecursiveSwarmService(manager, new RuntimeDirectTurnService(manager))
  };
}

function actionUnderstanding(originalRequest: string): ConversationUnderstanding {
  return {
    originalMessage: originalRequest,
    preparedPrompt: { originalMessage: originalRequest, workspaceMessage: originalRequest, droppedPreamble: "" },
    workspaceMessage: originalRequest,
    intentDecision: { kind: "workspace_action", language: "arabic", needsWorkspace: true, confidence: "high", rationale: "Create the requested interface." },
    routeDecision: { route: "orchestrated_run", confidence: "high", language: "arabic", normalizedPrompt: originalRequest, workspacePrompt: originalRequest, rationale: "Explicit recursive integration fixture." }
  };
}

function intentAndExpansionProvider(): LlmProvider {
  return {
    async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
      const name = (schema as { name?: string }).name;
      if (name === "intent-contract") {
        return {
          original_user_request: currentRequest,
          precise_rewrite: compiledInterpretation,
          assumptions: [],
          missing_questions: [],
          tradeoffs: [],
          priorities: {
            speed: { score: 50, rationale: "Bounded fixture." },
            quality: { score: 80, rationale: "Preserve the requested framework." },
            realism: { score: 80, rationale: "Use repository evidence." },
            fun: { score: 10, rationale: "Not requested." },
            security: { score: 80, rationale: "Keep approval boundaries." },
            cost: { score: 80, rationale: "Avoid unnecessary calls." }
          },
          definition_of_done: ["The requested interface exists."],
          non_goals: [],
          conflict_rules: ["Explicit user requirements remain authoritative."]
        } as T;
      }
      if (name === "expanded_goal_spec") {
        return {
          isAlreadyDetailed: true,
          expandedGoal: request.userPrompt,
          requirements: ["Create the requested interface."],
          acceptanceCriteria: ["Requested interface is available."],
          deliverableContract: "Create the requested interface.",
          constraints: [], nonGoals: [], qualityBar: ["Bounded implementation."]
        } as T;
      }
      throw new Error(`Unexpected fixture request: ${name}`);
    },
    async generateText(): Promise<string> {
      throw new Error("No text-provider request is expected in this budget-limited fixture.");
    }
  };
}

function atomicInterfaceProvider(): LlmProvider {
  return {
    async generateStructured<T>(request: LlmRequest, schema: unknown): Promise<T> {
      const name = (schema as { name?: string }).name;
      if (name === "expanded_goal_spec") {
        return {
          isAlreadyDetailed: true,
          expandedGoal: "Create a simple index.html page",
          requirements: ["Create index.html"], acceptanceCriteria: ["The HTML file contains the requested interface."],
          deliverableContract: "Create a complete HTML file at index.html.",
          constraints: [], nonGoals: [], qualityBar: ["Valid HTML."]
        } as T;
      }
      if (name === "goal_check") return { aligned: true, status: "aligned", findings: [], warnings: [] } as T;
      if (name === "atomicity_assessment") return { isAtomic: true, score: 1, rationale: "One HTML file.", failures: [] } as T;
      if (name === "structured_node_output") {
        return {
          kind: "generated_artifact", path: "index.html", artifact_type: "html",
          content: "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Interface</title></head><body><main><h1>Interface</h1></main></body></html>\n",
          description: "The requested HTML interface.", validation_steps: [],
          completeness_notes: ["Complete HTML file."], confidence: 1
        } as T;
      }
      throw new Error(`Unexpected fixture request: ${name}; purpose=${request.purpose}`);
    },
    async generateText(): Promise<string> {
      return "Proceed with the recorded plan.";
    }
  };
}
