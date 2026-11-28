import type { AgentRuntimeSession, ProjectMap } from "@hivo/protocol";
import type { SwarmMode } from "../orchestration/OrchestrationConfig.js";
import type { ConversationUnderstanding } from "./ConversationUnderstanding.js";
import type { RuntimeModeResolution } from "./RuntimeOrchestrationPreludeService.js";

export type SimpleRuntimeDispatchOptions = {
  resolvedMode: RuntimeModeResolution["mode"];
  projectMap: ProjectMap;
  thinkFirst: boolean;
  conversationUnderstanding?: ConversationUnderstanding;
};

export type RuntimeOrchestrationDispatchInput = {
  sessionId: string;
  prompt: string;
  projectMap: ProjectMap;
  modeResolution: RuntimeModeResolution;
  swarmMode: SwarmMode;
  thinkFirst: boolean;
  conversationUnderstanding?: ConversationUnderstanding;
  branches: {
    recursiveSwarm: () => Promise<AgentRuntimeSession>;
    recursiveFactory: () => Promise<AgentRuntimeSession>;
    providerBackedSwarm: () => Promise<AgentRuntimeSession>;
    simple: (options: SimpleRuntimeDispatchOptions) => Promise<AgentRuntimeSession>;
  };
};

export type RuntimeOrchestrationDispatchResult = {
  session: AgentRuntimeSession;
  branch: "recursive_swarm" | "recursive_factory" | "provider_backed_swarm" | "simple";
};

type RuntimeDispatchSelection = Pick<RuntimeOrchestrationDispatchInput, "prompt" | "modeResolution" | "swarmMode" | "conversationUnderstanding">;

// Use the same selection for pre-dispatch gates and actual execution.
export function selectRuntimeDispatchBranch(input: RuntimeDispatchSelection): RuntimeOrchestrationDispatchResult["branch"] {
  const kind = input.conversationUnderstanding?.intentDecision.kind;
  const route = input.conversationUnderstanding?.routeDecision.route;
  if (kind === "run_request" || (kind === "workspace_question" && route === "inspect_explain")) return "simple";
  // recursive_tree is a strategy for orchestration, not a mandate to orchestrate.
  if (input.modeResolution.mode === "simple_mode") return "simple";
  if (shouldUseRecursiveActionTree(input)) return "recursive_swarm";
  if (input.modeResolution.mode === "recursive_factory") return "recursive_factory";
  if (input.swarmMode === "recursive_tree" && route !== "swarm_readonly") return "recursive_swarm";
  if (shouldUseProviderBackedSwarm(input)) return "provider_backed_swarm";
  return input.swarmMode === "recursive_tree" ? "recursive_swarm" : "simple";
}

export class RuntimeOrchestrationDispatchService {
  async dispatch(input: RuntimeOrchestrationDispatchInput): Promise<RuntimeOrchestrationDispatchResult> {
    const branch = selectRuntimeDispatchBranch(input);
    switch (branch) {
      case "recursive_swarm": return { branch, session: await input.branches.recursiveSwarm() };
      case "recursive_factory": return { branch, session: await input.branches.recursiveFactory() };
      case "provider_backed_swarm": return { branch, session: await input.branches.providerBackedSwarm() };
      case "simple": return { branch, session: await input.branches.simple({
        resolvedMode: input.modeResolution.mode,
        projectMap: input.projectMap,
        thinkFirst: input.thinkFirst,
        conversationUnderstanding: input.conversationUnderstanding
      }) };
    }
  }
}

function shouldUseRecursiveActionTree(input: RuntimeDispatchSelection) {
  if (input.swarmMode !== "recursive_tree") return false;
  const normalized = input.prompt.toLowerCase();
  return /\brecursive\b[\s\S]{0,80}\b(child|children|childs|sub[- ]?tasks?|agents?|action|execute|execution|tree)\b/.test(normalized)
    || /\b(child|children|childs|sub[- ]?tasks?|agents?)\b[\s\S]{0,80}\brecursive\b/.test(normalized)
    || /\b(parent|llm)\b[\s\S]{0,100}\b(decide|decides|choose|chooses|split|splits)\b[\s\S]{0,100}\b(number|numbers|tasks?|prompts?|children|childs)\b/.test(normalized)
    || /\bchain of thou(?:gh)?t\b[\s\S]{0,100}\b(action|recursive|children|childs)\b/.test(normalized);
}

function shouldUseProviderBackedSwarm(input: RuntimeDispatchSelection) {
  if (input.modeResolution.mode !== "orchestrated_mode") return false;
  const route = input.conversationUnderstanding?.routeDecision.route;
  return route === "swarm_readonly" || route === "orchestrated_run" || input.swarmMode === "pipeline";
}
