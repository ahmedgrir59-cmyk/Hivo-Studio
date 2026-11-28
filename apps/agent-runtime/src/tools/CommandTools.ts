import type { CommandRequest, WorkerCapabilityGrant } from "@hivo/protocol";
import { randomUUID } from "node:crypto";
import { classifyCommandRisk, looksLikeBackgroundCommand, looksLikeNetworkCommand } from "./CommandPolicy.js";
import { assertGrantAllowsTool } from "./security.js";

export class CommandTools {
  constructor(private readonly workspacePath: string, private readonly grant?: WorkerCapabilityGrant) {}

  requestRun(sessionId: string, command: string, reason: string, executionMode?: "foreground" | "service", readinessPort?: number): CommandRequest {
    assertGrantAllowsTool(this.grant, "command.request_run");
    if (this.grant) {
      if (!this.grant.canRequestCommands) throw new Error("Capability grant does not allow command requests");
    }
    const mode = executionMode === "service" || executionMode === "foreground" ? executionMode : looksLikeBackgroundCommand(command) ? "service" : "foreground";
    if (readinessPort !== undefined && (!Number.isInteger(readinessPort) || readinessPort < 1 || readinessPort > 65535)) {
      throw new Error("Service readiness port must be an integer between 1 and 65535.");
    }
    if (readinessPort !== undefined && mode !== "service") throw new Error("Readiness port requires service execution mode.");
    const risk = classifyCommandRisk(command, this.workspacePath, mode);
    if (this.grant && !this.grant.allowedCommandRisks.includes(risk)) {
      throw new Error(`Capability grant does not allow ${risk} commands`);
    }
    const normalized = command.toLowerCase();
    if (this.grant && !this.grant.allowNetwork && looksLikeNetworkCommand(normalized)) {
      throw new Error("Capability grant does not allow network commands");
    }
    const provenance = [
      "Requested only; Rust terminal authority must approve and execute this command."
    ];
    if (looksLikeNetworkCommand(normalized)) {
      provenance.push("Network access detected.");
    }
    if (mode === "service") {
      provenance.push("Long-running or background process behavior detected.");
    }
    return {
      id: `cmd_${randomUUID()}`,
      sessionId,
      command,
      executionMode: mode,
      readinessPort,
      provenance: {
        source: "agent", trigger: "manual", sessionId, requestedBy: "agent",
        background: mode === "service", backgroundDetected: mode === "service",
        backgroundDetectionSource: executionMode === "service" ? "provider" : "heuristic"
      },
      cwd: this.workspacePath,
      risk,
      reason: `${reason} ${provenance.join(" ")}`.trim(),
      status: risk === "dangerous" ? "blocked" : "requested",
      createdAt: new Date().toISOString()
    };
  }
}
