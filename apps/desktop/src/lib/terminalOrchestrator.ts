import type { AgentRuntimeSession, CommandRequest, SafetySettings } from "@hivo/protocol";
import { executeApprovedCommand, reconcileApprovedCommandResult } from "./tauri";

type RuntimeCommandExecutionInput = {
  session: AgentRuntimeSession;
  request: CommandRequest;
  autoRun: boolean;
  safetySettings: Pick<
    SafetySettings,
    | "blockDangerousCommands"
    | "redactSecrets"
    | "allowNetworkCommands"
    | "autoRunMediumCommands"
    | "autoRunBackgroundCommands"
    | "autoRunNetworkCommands"
  >;
  sessionToken?: string;
};

export function canAutoRunRuntimeCommand(
  session: AgentRuntimeSession,
  request: CommandRequest,
  safetySettings: SafetySettings
) {
  const autonomyEnabled = session.accessProfile === "bounded_autonomy" || session.accessProfile === "auto_review" || session.accessProfile === "full_access";
  // Only fresh requests are eligible: running, terminal and unknown states must never replay.
  const readyToRun = request.status === "requested" || request.status === "approved";
  const hasUnappliedPatch = session.patchProposals.some((patch) => patch.status === "proposed" || patch.status === "approved");
  const riskAllowed =
    request.risk === "safe"
      ? safetySettings.autoRunSafeCommands
      : request.risk === "medium"
        ? safetySettings.autoRunMediumCommands
        : !safetySettings.blockDangerousCommands;
  const backgroundAllowed = !request.provenance?.background && !request.provenance?.backgroundDetected
    || safetySettings.autoRunBackgroundCommands;
  const networkAllowed = !request.provenance?.networkDetected || safetySettings.autoRunNetworkCommands;
  return autonomyEnabled
    && riskAllowed
    && backgroundAllowed
    && networkAllowed
    && !hasUnappliedPatch
    && readyToRun;
}

/**
 * Claim an agent command for automatic execution at most once per mounted desktop
 * lifetime. A Rust command can already have run when its result-report POST fails;
 * deleting this claim in a finally block would then execute it again on the next
 * runtime session update. Explicit retries must use a new request ID or the
 * operator's manual command action.
 */
export function claimAutoRunCommandAttempt(attempted: Set<string>, sessionId: string, requestId: string): boolean {
  const key = JSON.stringify([sessionId, requestId]);
  if (attempted.has(key)) return false;
  attempted.add(key);
  return true;
}

export function eligibleAutoRunCommandRequests(
  session: AgentRuntimeSession,
  settings: SafetySettings,
  attempted: ReadonlySet<string>
): CommandRequest[] {
  return session.commandRequests.filter((request) =>
    canAutoRunRuntimeCommand(session, request, settings) &&
    !attempted.has(JSON.stringify([session.id, request.id]))
  );
}

export function isDurablyClaimedCommand(error: unknown): boolean {
  return String(error).includes("command_execution_already_claimed:");
}

export async function executeRuntimeCommandRequest(input: RuntimeCommandExecutionInput) {
  try {
    return await executeApprovedCommand(
      input.session.id,
      input.request.id,
      input.request.command,
      input.autoRun,
      input.safetySettings,
      input.sessionToken,
      input.request.executionMode,
      input.request.readinessPort
    );
  } catch (error) {
    // The command may already have caused filesystem/process side effects.
    // Only retry delivery of Rust's persisted result, never execution.
    if (isDurablyClaimedCommand(error)) {
      return reconcileApprovedCommandResult(input.session.id, input.request.id, input.sessionToken);
    }
    throw error;
  }
}
