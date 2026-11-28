import type { LlmProvider } from "../llm/LlmProvider.js";
import { invokeReasoningProviderStructured } from "../runtime/ReasoningKernel.js";
import { extractLocalTaskObjective, type GoalCheckResult, type GoalAlignmentStatus, type MemoryEvidencePack, type RecursiveSwarmNode } from "./RecursiveSwarmModels.js";

export type GoalKeeperOptions = {
  provider?: LlmProvider;
  checkIntervalMs?: number;
};

const DEFAULT_CHECK_INTERVAL_MS = 30_000;

export class GoalKeeperAgent {
  private readonly provider?: LlmProvider;
  private readonly checkIntervalMs: number;

  constructor(options: GoalKeeperOptions = {}) {
    this.provider = options.provider;
    this.checkIntervalMs = options.checkIntervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
  }

  async checkAlignment(node: RecursiveSwarmNode, opts?: { pack?: MemoryEvidencePack }): Promise<GoalCheckResult> {
    if (!this.provider) {
      return this.providerUnavailableCheck("provider_unavailable");
    }
    return this.providerCheck(node, opts?.pack);
  }

  shouldRecheck(lastCheck: GoalCheckResult): boolean {
    const elapsed = Date.now() - new Date(lastCheck.timestamp).getTime();
    return elapsed >= this.checkIntervalMs;
  }

  private async providerCheck(node: RecursiveSwarmNode, pack?: MemoryEvidencePack): Promise<GoalCheckResult> {
    if (!this.provider) return this.providerUnavailableCheck("provider_unavailable");
    const ctxBlock = this.formatPackForCheck(pack);
    const localObjective = extractLocalTaskObjective(node.taskPrompt);
    const localDeliverable = node.contract?.expectedDeliverable || "Complete the assigned local objective.";
    try {
      const alignmentCheck = await invokeReasoningProviderStructured(
        this.provider,
        {
          purpose: "verify",
          reasoningStage: "verify",
          systemPrompt: `You are a Goal Keeper for a multi-agent coding system.
Judge contribution, not equivalence. The ORIGINAL GOAL is the user's authoritative scope; the expanded spec is only a planning aid and cannot add or replace requirements.
A root task must preserve the requested outcome. A child task contributes one local deliverable; do not require a child to satisfy the entire root goal. Assess its local objective, deliverable and responsibility together.
For example, if the user requests a report with calculations and charts, calculating one required total or validating a chart is aligned even though neither completes the report. A task that replaces the requested technology, adds an unrequested deployment, or contradicts an explicit constraint can be drift.
Do not assess implementation completeness here. Check for actual incompatibility with the original request, not missing unrelated portions of the root goal. A narrower scope alone is never evidence of drift.
Use aligned=true/status=aligned for a compatible task; minor_drift for a non-blocking concern, major_drift for a material conflict, unknown if evidence is insufficient. For any non-aligned status set aligned=false. Explain the specific conflict or uncertainty in findings.
Respond with strict JSON only.${ctxBlock ? `\n\n${ctxBlock}` : ""}`,
          userPrompt: `Evaluate the local assignment against the authoritative user goal.

ORIGINAL GOAL:
${node.goalEnvelope.originalGoal}

ASSIGNMENT KIND: ${node.kind === "root" ? "root" : "partial contribution"}
RESPONSIBILITY: ${node.contract?.responsibility ?? "Not specified"}
CURRENT TASK (for agent "${node.name}"):
${localObjective}
EXPECTED LOCAL DELIVERABLE:
${localDeliverable}
LOCAL VERIFICATION EXPECTATIONS:
${node.contract?.verificationExpectations.join(" | ") || "Not specified"}

Return the alignment verdict, not a completeness judgment.`,
          responseFormat: "json",
          maxOutputTokens: 256
        },
        {
          name: "goal_check",
          type: "object",
          additionalProperties: false,
          required: ["aligned", "status", "findings", "warnings"],
          properties: {
            aligned: { type: "boolean" },
            status: { type: "string", enum: ["aligned", "minor_drift", "major_drift", "unknown"] },
            findings: { type: "array", items: { type: "string" } },
            warnings: { type: "array", items: { type: "string" } }
          }
        }
      );

      const parsed = typeof alignmentCheck === "string"
        ? JSON.parse(alignmentCheck)
        : alignmentCheck;

      const status = this.determineStatus(parsed);
      if (typeof parsed.aligned !== "boolean" || parsed.aligned !== (status === "aligned") ||
          !["aligned", "minor_drift", "major_drift", "unknown"].includes(String(parsed.status)) ||
          !Array.isArray(parsed.findings) || !Array.isArray(parsed.warnings) ||
          !parsed.findings.every((item: unknown) => typeof item === "string") ||
          !parsed.warnings.every((item: unknown) => typeof item === "string")) {
        return this.providerUnavailableCheck("provider_failed", "Invalid or contradictory alignment verdict.");
      }
      return {
        checkpoint: "pre_execute" as const,
        aligned: parsed.aligned,
        status,
        findings: Array.isArray(parsed.findings) ? parsed.findings : [],
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return this.providerUnavailableCheck("provider_failed", error instanceof Error ? error.message : String(error));
    }
  }

  private providerUnavailableCheck(kind: "provider_unavailable" | "provider_failed", detail?: string): GoalCheckResult {
    return {
      checkpoint: "pre_execute" as const,
      aligned: false,
      status: "unknown",
      findings: [kind],
      warnings: [detail ? `GoalKeeper provider check ${kind}: ${detail}` : "GoalKeeper requires a configured provider; deterministic keyword alignment is not a runtime fallback."],
      timestamp: new Date().toISOString()
    };
  }

  private formatPackForCheck(pack?: MemoryEvidencePack): string {
    if (!pack) return "";
    const lines: string[] = ["=== Memory Evidence Pack ==="];
    if (pack.relevant_files.length) lines.push(`Relevant files: ${pack.relevant_files.slice(0, 6).join(", ")}`);
    if (pack.symbols.length) lines.push(`Symbols: ${pack.symbols.slice(0, 4).join(", ")}`);
    if (pack.warnings.length) lines.push(`Warnings: ${pack.warnings.slice(0, 2).join("; ")}`);
    lines.push(`Confidence: ${pack.confidence.toFixed(2)}, source: ${pack.context_source}`);
    if (pack.freshness_status === "stale") lines.push("WARNING: Evidence may be stale.");
    return lines.join("\n");
  }

  private determineStatus(parsed: Record<string, unknown>): GoalAlignmentStatus {
    if (parsed.status === "aligned") return "aligned";
    if (parsed.status === "minor_drift") return "minor_drift";
    if (parsed.status === "major_drift") return "major_drift";
    return "unknown";
  }
}
