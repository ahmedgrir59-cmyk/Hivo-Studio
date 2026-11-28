/** Presentation only. Never changes runtime state, policy or execution outcomes. */
export type StudioTheme = "light" | "dark";
export const THEME_KEY = "hivo.studio.theme";

export function readTheme(storage: Pick<Storage, "getItem">): StudioTheme {
  try { return storage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; }
  catch { return "light"; }
}

type DisplayTask = { id: string; title: string; status: "todo" | "in_progress" | "done" | "blocked" };
export function displayTasks(input: {
  tasks: DisplayTask[];
  plan?: { steps: { id: string; title: string; status: string }[] };
}): DisplayTask[] {
  // RunEngine's display plan may say completed before tasks begin. Only actual
  // task records are execution evidence; a plan alone is an intended checklist.
  return input.tasks.length ? input.tasks : (input.plan?.steps ?? []).map((step) => ({
    id: step.id, title: step.title, status: "todo"
  }));
}

export function sessionIndicator(status: string): "approval" | "complete" | "working" | "failed" | "idle" {
  if (status === "needs_approval") return "approval";
  if (status === "completed") return "complete";
  if (status === "running") return "working";
  if (["failed", "failed_provider", "blocked", "expired"].includes(status)) return "failed";
  return "idle";
}

export function shouldOpenWorkbench(input: {
  status?: string;
  lifecycleStage: string;
  patchProposals: { id: string }[];
  commandExecutions: unknown[];
  previewRecommendation?: unknown;
  verificationResult?: unknown;
  nextAction?: { kind: string };
}) {
  // Viewing code/preview is deferred until the run finishes. Execution continues
  // independently of whether the user has the workspace panel open.
  return input.status === "completed" && Boolean(input.patchProposals.length || input.commandExecutions.length
    || input.previewRecommendation || input.verificationResult
    || input.nextAction?.kind === "preview_ready" || input.nextAction?.kind === "confirm_preview");
}

export function nextWorkbenchVisibility(input: {
  sessionId: string; handledSessionId: string; visible: boolean; hasEvidence: boolean;
}) {
  return input.sessionId !== input.handledSessionId && input.hasEvidence ? true : input.visible;
}

export const STAGE_LABELS: Record<string, string> = {
  INTAKE: "Understanding", THINK: "Thinking", PLAN: "Planning", CONTEXT_GATHER: "Exploring",
  EXECUTION_DRAFT: "Coding", SELF_REVIEW: "Reviewing", CROSS_REVIEW: "Reviewing",
  VALIDATION: "Testing", APPROVAL: "Approval needed", APPLY: "Applying changes",
  POST_VERIFY: "Verifying", DONE: "Run finished", BLOCKED: "Needs attention", FAILED: "Run failed"
};

/** Only real runtime events can replace the current task label. No fabricated activity ticker. */
export type ExecutionProgressEvidence = {
  taskTitle?: string;
  summary: string;
  status: string;
  createdAt?: string;
  targetFiles?: string[];
};

export function currentExecutionActivity(
  status: string,
  taskTitle: string | undefined,
  events: readonly ExecutionProgressEvidence[],
  stage: string
): string {
  if (status === "needs_approval") return "Waiting for approval";
  if (status === "blocked") return "Execution blocked; see details";
  if (status === "failed" || status === "failed_provider") return "Execution failed; see details";
  if (status !== "running") return "";
  const latest = events.at(-1);
  return latest?.summary?.trim() || taskTitle || stage;
}

/** A step's expanded evidence must belong to that step, never the adjacent step. */
export function stepEvidence(title: string, events: readonly ExecutionProgressEvidence[]): ExecutionProgressEvidence | undefined {
  const normalized = title.trim().toLowerCase();
  return [...events].reverse().find((event) => event.taskTitle?.trim().toLowerCase() === normalized);
}
