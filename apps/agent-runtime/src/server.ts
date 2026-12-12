import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import type { FastifyInstance, FastifyReply } from "fastify";
import type {
  CreateRuntimeSessionRequest,
  AgentScopedMessageRequest,
  FactoryApprovalDecisionRequest,
  RecursiveBranchExecutionStartRequest,
  ReportCommandResultRequest,
  ReportPatchApplyResultRequest,
  RuntimeTurnRequest
} from "@hivo/protocol";
import { loadConfig, type RuntimeConfig } from "./config.js";
import { AgentRuntime, ProviderConfigurationError } from "./runtime/AgentRuntime.js";
import { EventBus } from "./runtime/EventBus.js";
import { SessionManager, type SessionTokenValidation } from "./runtime/SessionManager.js";
import { ChatPrivacyLock, ChatLockError } from "./runtime/ChatPrivacyLock.js";
import { allowedRuntimeOrigin } from "./runtime/RuntimeOriginPolicy.js";

export type RuntimeServer = {
  app: FastifyInstance;
  runtime: AgentRuntime;
  sessionManager: SessionManager;
  workspaceFingerprint?: string;
};

export async function buildServer(config: RuntimeConfig = loadConfig()): Promise<RuntimeServer> {
  const app = Fastify({ logger: false });
  const startedAt = new Date().toISOString();
  const eventBus = new EventBus();
  const sessionManager = new SessionManager(config.storageDir, eventBus);
  await sessionManager.load();
  const runtime = new AgentRuntime(config, sessionManager);
  const chatLock = new ChatPrivacyLock(config.chatLockFile ?? path.join(config.storageDir, "chat-lock-v1.json"));

  // Compute workspace fingerprint for runtime identity checking
  const workspaceFingerprint = computeWorkspaceFingerprint(config.storageDir);

  app.addHook("onRequest", async (request, reply) => {
    const origin = allowedRuntimeOrigin(request.headers.origin);
    if (origin === null) {
      return reply.status(403).send({ code: "origin_not_allowed", error: "Browser origin is not authorized to access the local agent runtime." });
    }
    if (origin) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Vary", "Origin");
    }
    reply.header("Access-Control-Allow-Headers", "content-type,x-hivo-session-token,x-orchcode-session-token");
    reply.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  });

  app.options("*", async (_request, reply) => reply.status(204).send());

  // Keep the existing session-token checks intact; the privacy gate is additive.
  app.addHook("preHandler", async (request, reply) => {
    const params = request.params as { id?: string } | undefined;
    const route = request.routeOptions.url ?? "";
    if (route.startsWith("/sessions/:id") && params?.id && !chatLock.allows(params.id)) {
      // Results already authorized by the existing Rust/runtime boundary must still be recorded.
      if (route.endsWith("/result")) return;
      return reply.status(423).send({ code: "chat_locked", error: "Protected chat is locked." });
    }
  });
  // An in-flight result can finish durably after relock, but its response must not disclose the chat.
  app.addHook("onSend", async (request, reply, payload) => {
    const id = (request.params as { id?: string } | undefined)?.id;
    if (request.routeOptions.url?.startsWith("/sessions/:id") && id && !chatLock.allows(id) && reply.statusCode !== 423 && reply.statusCode !== 401) {
      reply.code(423).type("application/json");
      return JSON.stringify({ code: "chat_locked", error: "Protected chat is locked." });
    }
    return payload;
  });
  app.get("/chat-lock/status", async (_request, reply) => { reply.header("Cache-Control", "no-store"); return chatLock.status(); });
  app.get("/chat-lock/access/:id", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { id } = request.params as { id: string };
    return chatLock.allows(id) ? { allowed: true, protected: chatLock.status().protectedIds.includes(id) } : reply.status(423).send({ allowed: false, protected: true });
  });
  app.post("/chat-lock/action", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const body = request.body as { action?: string; id?: string; password?: string } | undefined;
    try {
      if (body?.action === "unlock") return chatLock.unlock(body.password);
      if (body?.action === "relock") return chatLock.relock();
      if (body?.action === "protect") {
        const session = body.id ? sessionManager.getSession(body.id) : undefined;
        if (session && ["running", "needs_approval"].includes(session.status)) return reply.status(409).send({ error: "Wait for the chat task to finish before protecting it." });
        return chatLock.protect(body.id, body.password);
      }
      if (body?.action === "remove") return chatLock.remove(body.id);
      return reply.status(400).send({ error: "Invalid chat lock action." });
    } catch (error) {
      if (error instanceof ChatLockError) return reply.status(error.status).send({ error: error.message });
      return reply.status(500).send({ error: "Chat protection could not be saved or verified." });
    }
  });

  app.get("/health", async () => ({
    status: "ok",
    mode: config.defaultMode,
    startedAt,
    buildVersion: process.env.HIVO_BUILD_VERSION ?? "dev",
    sourceCommit: process.env.HIVO_BUILD_COMMIT ?? "unknown",
    nodeVersion: process.version,
    platform: process.platform,
    workspaceFingerprint,
    pid: process.pid
  }));

  app.post("/sessions", async (request, reply) => {
    const body = request.body as CreateRuntimeSessionRequest;
    if (!body?.workspacePath || !body.userPrompt) {
      return reply.status(400).send({ error: "workspacePath and userPrompt are required" });
    }
    try {
      return await runtime.createSession(body);
    } catch (error) {
      if (error instanceof ProviderConfigurationError) {
        return reply.status(400).send({ error: error.message, code: error.code });
      }
      throw error;
    }
  });

  app.post("/sessions/:id/token/renew", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const token = request.headers["x-hivo-session-token"];
    if (typeof token !== "string") return reply.status(401).send({ code: "unauthorized", error: "Bearer token header required." });
    try {
      return await sessionManager.renewSessionToken(id, token);
    } catch {
      return reply.status(401).send({ code: "unauthorized", error: "Session renewal rejected." });
    }
  });

  app.post("/sessions/:id/turn", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as RuntimeTurnRequest;
    if (!body?.message) {
      return reply.status(400).send({ error: "message is required" });
    }
    return runtime.runTurn(id, body.message, { thinkFirst: body.thinkFirst });
  });

  app.get("/sessions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const session = runtime.getSession(id);
    if (!session) return reply.status(404).send({ error: "Session not found" });
    return session;
  });

  app.post("/sessions/:id/agents/:agentId/messages", async (request, reply) => {
    const { id, agentId } = request.params as { id: string; agentId: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as AgentScopedMessageRequest;
    if (!body?.message?.trim()) {
      return reply.status(400).send({ error: "message is required" });
    }
    try {
      return await runtime.sendAgentScopedMessage(id, agentId, body.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/agent_not_found/.test(message)) return reply.status(404).send({ error: "Agent not found" });
      if (/agent_not_messageable/.test(message)) return reply.status(400).send({ error: "Node does not accept scoped messages" });
      if (/agent_message_empty/.test(message)) return reply.status(400).send({ error: "message is required" });
      if (error instanceof ProviderConfigurationError) {
        return reply.status(409).send({ error: error.message, code: error.code });
      }
      return reply.status(409).send({ error: message });
    }
  });

  app.post("/sessions/:id/factory/product-spec/decision", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as FactoryApprovalDecisionRequest;
    if (!isFactoryDecision(body?.decision)) return reply.status(400).send({ error: "valid decision is required" });
    try {
      return await runtime.decideProductSpec(id, body);
    } catch (error) {
      return reply.status(409).send({ error: String(error) });
    }
  });

  app.post("/sessions/:id/factory/technical-plan/decision", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as FactoryApprovalDecisionRequest;
    if (!isFactoryDecision(body?.decision)) return reply.status(400).send({ error: "valid decision is required" });
    try {
      return await runtime.decideTechnicalPlan(id, body);
    } catch (error) {
      return reply.status(409).send({ error: String(error) });
    }
  });

  app.post("/sessions/:id/factory/branch-execution/start", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as RecursiveBranchExecutionStartRequest;
    if (body?.approved !== true) return reply.status(400).send({ error: "approved=true is required" });
    try {
      return await runtime.startRecursiveBranchExecution(id, body);
    } catch (error) {
      return reply.status(409).send({ error: String(error) });
    }
  });

  app.get("/sessions/:id/events", async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
      ...(allowedRuntimeOrigin(request.headers.origin) ? { "access-control-allow-origin": request.headers.origin! } : {})
    });
    const unsubscribe = eventBus.subscribe((event) => {
      if (!chatLock.allows(id)) { reply.raw.end(); return; }
      if ("sessionId" in event && event.sessionId !== id) return;
      if (event.type === "runtime.session.updated" && event.session.id !== id) return;
      reply.raw.write(`event: ${event.type}\n`);
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    });
    const lockCheck = setInterval(() => { if (!chatLock.allows(id)) reply.raw.end(); }, 1000);
    const cleanup = () => { clearInterval(lockCheck); unsubscribe(); };
    request.raw.on("close", cleanup);
    reply.raw.on("close", cleanup);
  });

  app.post("/sessions/:id/patches/:patchId/approve", async (request, reply) => {
    const { id, patchId } = request.params as { id: string; patchId: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    try {
      return await runtime.approvePatch(id, patchId);
    } catch (error) {
      return reply.status(404).send({ error: String(error) });
    }
  });

  app.post("/sessions/:id/patches/:patchId/reject", async (request, reply) => {
    const { id, patchId } = request.params as { id: string; patchId: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    try {
      return await runtime.rejectPatch(id, patchId);
    } catch (error) {
      return reply.status(404).send({ error: String(error) });
    }
  });

  app.post("/sessions/:id/patches/:patchId/result", async (request, reply) => {
    const { id, patchId } = request.params as { id: string; patchId: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as ReportPatchApplyResultRequest;
    if (!body?.status || !body?.message) {
      return reply.status(400).send({ error: "status and message are required" });
    }
    try {
      return await runtime.reportPatchApplyResult(id, patchId, body);
    } catch (error) {
      return reply.status(404).send({ error: String(error) });
    }
  });

  app.post("/sessions/:id/commands/:requestId/approve", async (request, reply) => {
    const { id, requestId } = request.params as { id: string; requestId: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    try {
      const session = await sessionManager.updateSession(id, (draft) => {
        if (["completed", "blocked", "failed", "failed_provider", "expired"].includes(draft.status)) {
          throw new Error(`command_session_terminal: ${id}`);
        }
        const command = draft.commandRequests.find((item) => item.id === requestId);
        if (!command) throw new Error(`command_request_not_found: ${requestId}`);
        if (command.status !== "requested" && command.status !== "approved") {
          throw new Error(`command_request_not_approvable: ${requestId}`);
        }
        command.status = "approved";
      });
      const approved = session.commandRequests.find((item) => item.id === requestId);
      if (approved) eventBus.publish({ type: "runtime.command.approved", sessionId: id, commandRequest: approved });
      return session;
    } catch (error) {
      return reply.status(409).send({ error: String(error) });
    }
  });

  app.post("/sessions/:id/commands/:requestId/result", async (request, reply) => {
    const { id, requestId } = request.params as { id: string; requestId: string };
    const auth = authorizeSessionRequest(sessionManager, id, request);
    if (!auth.ok) return sendSessionAuthFailure(reply, auth);
    const body = request.body as ReportCommandResultRequest;
    if (!body?.command || !body?.cwd || !body?.risk || !body?.status) {
      return reply.status(400).send({ error: "command, cwd, risk, and status are required" });
    }
    try {
      return await runtime.reportCommandResult(id, requestId, body);
    } catch (error) {
      return reply.status(404).send({ error: String(error) });
    }
  });

  return { app, runtime, sessionManager };
}

function isFactoryDecision(value: unknown): value is FactoryApprovalDecisionRequest["decision"] {
  return value === "approved" || value === "rejected" || value === "changes_requested";
}

function authorizeSessionRequest(sessionManager: SessionManager, sessionId: string, request: { headers: Record<string, unknown>; query?: unknown }) {
  const header = request.headers["x-hivo-session-token"] ?? request.headers["x-orchcode-session-token"];
  const queryToken =
    typeof request.query === "object" && request.query && "token" in request.query
      ? String((request.query as { token?: unknown }).token ?? "")
      : undefined;
  const token = typeof header === "string" ? header : Array.isArray(header) ? header[0] : queryToken;
  return sessionManager.checkSessionToken(sessionId, token);
}

function sendSessionAuthFailure(reply: FastifyReply, auth: Extract<SessionTokenValidation, { ok: false }>) {
  return reply.status(401).send({ error: auth.message, code: auth.code });
}

function computeWorkspaceFingerprint(storageDir: string): string {
  const checksums: string[] = [];
  const candidates = ["package.json", "Cargo.toml", "pyproject.toml", "go.mod", ".git/config", "tsconfig.json"];
  for (const candidate of candidates) {
    const candidatePath = path.join(storageDir, candidate);
    if (existsSync(candidatePath)) {
      try {
        const content = readFileSync(candidatePath, "utf-8").slice(0, 4096);
        checksums.push(createHash("sha256").update(content).digest("hex"));
      } catch { /* skip unreadable */ }
    }
  }
  return checksums.length ? createHash("sha256").update(checksums.join("|")).digest("hex").slice(0, 16) : `pid_${process.pid}`;
}

export function terminateStaleRuntime(pid: number, port: number): Promise<void> {
  return new Promise((resolve) => {
    if (process.platform === "win32") {
      try {
        execSync(`taskkill /PID ${pid} /T /F`, { timeout: 5000 });
      } catch { /* process may already be dead */ }
      // Confirm port release
      const maxAttempts = 10;
      let attempts = 0;
      const check = () => {
        attempts++;
        try {
          execSync(`netstat -ano | findstr :${port} | findstr LISTENING`, { timeout: 3000 });
          if (attempts < maxAttempts) setTimeout(check, 300);
          else resolve();
        } catch {
          resolve(); // Port released
        }
      };
      check();
    } else {
      try {
        process.kill(pid, "SIGKILL");
      } catch { /* process may already be dead */ }
      resolve();
    }
  });
}
