/**
 * TEST ONLY — deterministic visual fixtures for the real Hivo App.tsx.
 *
 * Never import this module from src, the runtime, or a production entry point.
 * No provider, filesystem write, patch application, or command is performed.
 * The contract's `mode: "real_provider"` is its only legal mode value; it is
 * fixture input, not a claim that a provider produced any of these records.
 * All IPC calls remain in browser memory, and runtime HTTP is intercepted.
 *
 * Usage:
 *   const fixture = await installStudioFixtures(page, { state: "coding", theme: "light" });
 *   await page.goto("http://127.0.0.1:1420");
 *   await fixture.ready();
 *   await page.screenshot({ path: "coding-light.png" });
 *
 * Use a fresh Playwright page/context for each state. Only one installation
 * is supported per page because addInitScript intentionally survives reloads.
 */

const NOTICE = "Browser QA fixture only; no provider or command was executed.";
const HOSPITAL_PATH = "/__hivo_visual_qa__/Hospital Management";
const NLP_PATH = "/__hivo_visual_qa__/NLP";
const EHTIMAM_PATH = "/__hivo_visual_qa__/Ehtimam";
const PATIENTS_PATH = "src/pages/Patients.tsx";

const PATIENTS_BEFORE = [
  "import React from 'react';",
  "import { PageHeader } from '@/components/PageHeader';",
  "import { PatientsTable } from '@/components/PatientsTable';",
  "import { samplePatients } from '@/data/patients';",
  "",
  "export default function Patients() {",
  "  return (",
  "    <main className=\"patients-page\">",
  "      <h1>Patients</h1>",
  "    </main>",
  "  );",
  "}"
];
const PATIENTS_AFTER = [
  ...PATIENTS_BEFORE.slice(0, 8),
  "      <PageHeader title=\"Patients\" />",
  "      <PatientsTable data={samplePatients} pageSize={10} />",
  ...PATIENTS_BEFORE.slice(9)
].join("\n");

const PATIENTS_DIFF = [
  `diff --git a/${PATIENTS_PATH} b/${PATIENTS_PATH}`,
  `--- a/${PATIENTS_PATH}`,
  `+++ b/${PATIENTS_PATH}`,
  "@@ -1,12 +1,13 @@",
  ...PATIENTS_BEFORE.slice(0, 8).map(line => ` ${line}`),
  "-      <h1>Patients</h1>",
  "+      <PageHeader title=\"Patients\" />",
  "+      <PatientsTable data={samplePatients} pageSize={10} />",
  ...PATIENTS_BEFORE.slice(9).map(line => ` ${line}`),
  ""
].join("\n");

const PREVIEW_HTML = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Patients · Browser QA fixture</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#fffdf9;color:#2b302e;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.layout{display:grid;grid-template-columns:155px minmax(0,1fr);min-height:100vh}.nav{padding:20px 12px;border-right:1px solid #e8e3da;background:#faf7f0}
.brand{font-size:12px;font-weight:650;line-height:1.6;margin:0 0 22px;padding:0 6px}.brand i{color:#5c9c87;font-size:18px;font-style:normal;margin-right:7px}
.nav a{display:block;text-decoration:none;color:#59615b;border-radius:8px;margin:5px 0;padding:10px 12px;font-size:12px}.nav a.active{background:#e3f0e8;color:#286c53;font-weight:600}
main{padding:21px 19px}header{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-bottom:20px}h1{font-size:24px;letter-spacing:-.7px;margin:0}input{padding:9px 11px;border:1px solid #e5e0d8;border-radius:9px;max-width:160px;background:#fffefc;font:11px inherit}
table{width:100%;border:1px solid #e7e0d5;border-spacing:0;border-radius:12px;overflow:hidden;font-size:12px}th{text-align:left;padding:12px;background:#f4f0e9;color:#686c65;font-weight:500}td{padding:13px 12px;border-top:1px solid #eee9e1}th:last-child,td:last-child{text-align:right}.status{display:inline-block;border-radius:20px;padding:4px 8px;background:#e6f2e1;color:#47743d;font-size:10px}.status::before{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;background:#77a24c;margin-right:5px}.more{border:1px solid #e4ddd2;border-radius:6px;background:#fffdf9;font:13px inherit;color:#4e5651}.note{margin-top:14px;color:#86877f;font-size:9px}
@media(max-width:520px){.layout{grid-template-columns:105px minmax(0,1fr)}.nav{padding:16px 7px}main{padding:18px 10px}header{flex-wrap:wrap}h1{font-size:20px}td,th{padding:10px 7px}.brand{font-size:10px}.nav a{font-size:10px;padding:9px 7px}}
</style></head><body><div class="layout"><aside class="nav"><div class="brand"><i>✚</i>Hospital<br>Management</div><a href="#dashboard">Dashboard</a><a href="#patients" class="active">Patients</a><a href="#appointments">Appointments</a><a href="#reports">Reports</a></aside><main><header><h1>Patients</h1><input aria-label="Search fixture patients" placeholder="Search patients…"></header><table><thead><tr><th>ID</th><th>Name</th><th>Status</th><th>Action</th></tr></thead><tbody><tr><td>P-001</td><td>A. Karim</td><td><span class="status">Active</span></td><td><button class="more" aria-label="Patient actions">···</button></td></tr><tr><td>P-002</td><td>M. Ali</td><td><span class="status">Active</span></td><td><button class="more" aria-label="Patient actions">···</button></td></tr><tr><td>P-003</td><td>S. Noor</td><td><span class="status">Active</span></td><td><button class="more" aria-label="Patient actions">···</button></td></tr><tr><td>P-004</td><td>R. Sami</td><td><span class="status">Active</span></td><td><button class="more" aria-label="Patient actions">···</button></td></tr></tbody></table><p class="note">Browser QA fixture · synthetic records · no connected patient data</p></main></div></body></html>`;

function createSession({ id, title, state = "coding", workspacePath = HOSPITAL_PATH, at }) {
  const testing = state === "testing";
  const taskTitles = ["Set up page", "Load sample data", "Build patients table", "Search and filters", "Pagination", "Review"];
  const tasks = taskTitles.map((taskTitle, index) => ({
    id: `${id}-task-${index + 1}`, sessionId: id, title: taskTitle,
    status: testing ? "done" : index < 2 ? "done" : index === 2 ? "in_progress" : "todo",
    agentRole: "UI developer", createdAt: at
  }));
  const session = {
    id, fixtureOnly: true, fixtureNotice: NOTICE, workspacePath,
    mode: "real_provider", responseLanguage: "en", trustProfile: "strict_gated",
    executionMode: "simple_mode", resolvedExecutionMode: "simple_mode",
    accessProfile: "default_permissions",
    declaredAccess: {
      accessProfile: "default_permissions", trustProfile: "strict_gated",
      requestedAuthority: "human_gated", requestedCapabilities: ["read_workspace", "propose_patch"], note: NOTICE
    },
    runMode: "normal_run", runPhases: [], decisionLedger: [], thinkFirst: false,
    userPrompt: "Build the Patients page with search, filters and pagination.",
    agentName: "Hivo", status: testing ? "completed" : "running",
    lifecycleStage: testing ? "DONE" : "EXECUTION_DRAFT",
    taskState: {
      version: 1, phase: testing ? "completed" : "planning",
      pendingCommandIds: [], completedCommandIds: [], failedCommandIds: [], transitions: [],
      restoreState: { source: "snapshot_restored", disposition: testing ? "terminal" : "resumable", warnings: [NOTICE], restoredAt: at }
    },
    messages: [
      { id: `${id}-message-user`, role: "user", content: "Build the Patients page with search, filters and pagination.", createdAt: at },
      { id: `${id}-message-assistant`, role: "assistant", content: `${title}\n\n${testing ? "The fixture review contains a failing pagination check and a check that was not run. Open Test to inspect the distinct outcomes." : "I’m building the table. You can review the proposed changes and the local fixture preview as each part is ready."}`, providerRequestRefs: [], createdAt: at }
    ],
    plan: { summary: title, steps: tasks.map(task => ({ id: task.id, title: task.title, detail: NOTICE, status: task.status === "done" ? "completed" : task.status === "in_progress" ? "in_progress" : "pending" })), acceptanceCriteria: ["Search, filters, and pagination have explicit checks."], risks: [NOTICE] },
    tasks, toolCalls: [], toolIntents: [], artifacts: [], commandRequests: [], commandExecutions: [], backgroundJobs: [], reasoningSummaries: [],
    patchProposals: [{
      id: `${id}-patch-patients`, sessionId: id, title: "Build patients table", summary: NOTICE,
      riskLevel: "low", filesChanged: [{ path: PATIENTS_PATH, changeType: "modify", explanation: "Test fixture patch for the diff viewer." }],
      artifacts: [{ path: PATIENTS_PATH, content: PATIENTS_AFTER }],
      unifiedDiff: PATIENTS_DIFF, requiresApproval: true, status: "proposed", createdAt: at
    }],
    progressEvents: [{
      id: `${id}-progress`, sessionId: id, stage: testing ? "completed" : "working",
      agentName: "Hivo", role: "UI developer", taskTitle: testing ? "Review verification results" : "Build patients table",
      summary: NOTICE, status: testing ? "completed" : "running", targetFiles: [PATIENTS_PATH], createdAt: at
    }],
    agentWorkStatuses: [{
      agentName: "Hivo", role: "UI developer", taskTitle: "Build patients table", objective: NOTICE,
      status: testing ? "completed" : "running", targetFiles: [PATIENTS_PATH], summary: NOTICE, updatedAt: at
    }],
    previewRecommendation: { type: "url", target: "http://127.0.0.1:5173/patients", description: "Playwright-served browser QA fixture; no development server is running." },
    createdAt: at, updatedAt: at
  };
  if (testing) {
    session.verificationResult = {
      id: `${id}-verification`, sessionId: id, status: "failed", truthStatus: "unverified",
      summary: "Browser QA fixture: mixed verification outcomes. These checks were not executed; this data exercises the result UI.",
      checks: [
        { id: "fixture-check-types", name: "TypeScript types", label: "TypeScript types", command: "npm run typecheck", status: "passed", detail: "TEST FIXTURE: passed branch. No command was executed.", exitCode: 0, startedAt: at, completedAt: at },
        { id: "fixture-check-table", name: "Patients table renders", label: "Patients table renders", command: "npm test -- patients-table", status: "passed", detail: "TEST FIXTURE: passed table rendering outcome. No command was executed.", exitCode: 0, startedAt: at, completedAt: at },
        { id: "fixture-check-search", name: "Search filters patient rows", label: "Search filters patient rows", command: "npm test -- patient-search", status: "passed", detail: "TEST FIXTURE: passed filter outcome. No command was executed.", exitCode: 0, startedAt: at, completedAt: at },
        { id: "fixture-check-pagination", name: "Pagination keeps the current filter", label: "Pagination keeps the current filter", command: "npm test -- patient-pagination", status: "failed", detail: "TEST FIXTURE: expected filtered page 2; the fixture outcome reports page 1. This failure is deliberately retained.", exitCode: 1, startedAt: at, completedAt: at },
        { id: "fixture-check-browser", name: "End-to-end browser checks", label: "End-to-end browser checks", command: "npm run test:e2e", status: "not_run", detail: "TEST FIXTURE: this check has not run. No execution or success is inferred." }
      ],
      createdAt: at, updatedAt: at
    };
  }
  return session;
}

/**
 * @param {import("playwright").Page} page A fresh, test-owned Playwright page.
 * @param {{state?: "home" | "coding" | "testing", theme?: "light" | "dark"}} options
 */
export async function installStudioFixtures(page, { state = "home", theme = "light" } = {}) {
  if (!["home", "coding", "testing"].includes(state)) throw new Error(`Unknown Studio fixture state: ${state}`);
  if (!["light", "dark"].includes(theme)) throw new Error(`Unknown Studio fixture theme: ${theme}`);
  const at = new Date(Date.now() - 3 * 60_000).toISOString();
  const id = `studio-visual-qa-${state === "testing" ? "testing" : "coding"}`;
  const session = createSession({ id, title: "Build patients page", state: state === "testing" ? "testing" : "coding", at });
  const sessions = {
    [id]: session,
    "studio-visual-qa-landing": createSession({ id: "studio-visual-qa-landing", title: "Improve landing page", workspacePath: EHTIMAM_PATH, at }),
    "studio-visual-qa-sales": createSession({ id: "studio-visual-qa-sales", title: "Explore sales data", workspacePath: NLP_PATH, at }),
    "studio-visual-qa-auth": createSession({ id: "studio-visual-qa-auth", title: "Fix sign-in flow", workspacePath: EHTIMAM_PATH, at })
  };
  const projects = [
    { path: HOSPITAL_PATH, name: "Hospital Management", lastSessionId: id, lastOpenedAt: at },
    { path: NLP_PATH, name: "NLP", lastSessionId: "studio-visual-qa-sales", lastOpenedAt: at },
    { path: EHTIMAM_PATH, name: "Ehtimam", lastSessionId: "studio-visual-qa-landing", lastOpenedAt: at }
  ];
  const recentSessions = Object.values(sessions).map(item => ({
    id: item.id, workspacePath: item.workspacePath,
    workspaceName: projects.find(project => project.path === item.workspacePath)?.name ?? "Fixture project",
    title: item.plan.summary, status: item.id === id ? item.status : "completed", updatedAt: at
  }));
  const provider = {
    id: "studio-browser-qa-provider", providerType: "ollama", providerName: "Browser QA fixture",
    baseUrl: "http://127.0.0.1:11434", selectedModel: "Local model", apiKeyConfigured: false,
    isValid: true, lastValidatedAt: at, fixtureOnly: true
  };

  // This route intercepts the runtime port; it does not bind or start a server.
  await page.route(/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):4317\//, async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/health" && route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ status: "ok", mode: "real_provider", startedAt: at, fixtureOnly: true, notice: NOTICE }) });
      return;
    }
    await route.fulfill({ status: 403, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ code: "fixture_execution_blocked", message: "Browser QA fixtures never execute runtime actions." }) });
  });
  await page.route(/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):11434\//, route => route.abort("blockedbyclient"));
  await page.route("http://127.0.0.1:5173/**", route => route.fulfill({ status: 200, contentType: "text/html", body: PREVIEW_HTML }));

  await page.addInitScript(({ state, theme, at, id, sessions, projects, recentSessions, provider, patientsBefore, notice }) => {
    // addInitScript also runs in preview frames; inject only into the app window.
    if (window.top !== window) return;
    if (!["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname)) return;
    const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const log = [];
    const marker = { fixtureOnly: true, notice, state, theme, sessionId: id, ready: false, error: null, ipcCalls: log, openedSession: false };
    Object.defineProperty(window, "__HIVO_STUDIO_FIXTURE__", { value: marker, configurable: true });
    const seed = {
      "hivo.studio.theme": theme,
      "hivo.recentWorkspaces": JSON.stringify(projects),
      "hivo.recentSessions": JSON.stringify(recentSessions),
      "hivo.lastWorkspace": projects[0].path,
      "hivo.sessionTokens": "{}",
      "hivo.collapsedProjects": JSON.stringify([projects[1].path, projects[2].path]),
      "hivo.archivedSessions": "[]", "hivo.pinnedSessions": "[]",
      "hivo.promptHistory": "[]", "hivo.sidebarWidth": "272",
      "hivo.fullAccessAcknowledged": "true", "hivo.sessionTitleMigration.v1": "true",
      "hivo.petVisible": "true", "hivo.rtlTextMode": "false"
    };
    for (const key of Object.keys(localStorage)) if (key.startsWith("hivo.")) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
    let activeWorkspace = null;
    let callbackId = 1;
    const callbacks = new Map();
    function workspaceInfo(path) {
      const known = projects.find(project => project.path === path);
      if (!known) throw new Error("Browser QA fixture refuses unknown workspaces.");
      return { path, name: known.name, isGitRepo: true, currentBranch: "fixture/patients", importantFiles: ["README.md", "package.json", "src/pages/Patients.tsx"], languages: { TypeScript: 12, CSS: 2 }, packageManagers: ["npm"], testCommands: ["npm run typecheck", "npm test"] };
    }
    const files = [
      { path: "src", name: "src", isDir: true, isSecretCandidate: false },
      { path: "src/pages", name: "pages", isDir: true, isSecretCandidate: false },
      { path: "src/pages/Patients.tsx", name: "Patients.tsx", isDir: false, isSecretCandidate: false },
      { path: "src/components", name: "components", isDir: true, isSecretCandidate: false },
      { path: "src/components/PatientsTable.tsx", name: "PatientsTable.tsx", isDir: false, isSecretCandidate: false },
      { path: "package.json", name: "package.json", isDir: false, isSecretCandidate: false },
      { path: "README.md", name: "README.md", isDir: false, isSecretCandidate: false }
    ];
    const readFile = path => {
      const normalized = String(path).replaceAll("\\", "/");
      if (normalized.endsWith("src/pages/Patients.tsx")) return patientsBefore;
      if (normalized.endsWith("README.md")) return `# Browser QA fixture\n\n${notice}\n`;
      if (normalized.endsWith("package.json")) return JSON.stringify({ name: "hivo-visual-qa-fixture", private: true, scripts: { typecheck: "tsc --noEmit", test: "vitest run" } }, null, 2);
      if (normalized.endsWith("src/components/PatientsTable.tsx")) return "// Browser QA fixture only\nexport function PatientsTable() { return null; }\n";
      throw new Error("Browser QA fixture has no content for that file.");
    };
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      transformCallback(callback) { const next = callbackId++; callbacks.set(next, callback); return next; },
      unregisterCallback(callback) { callbacks.delete(callback); },
      convertFileSrc() { throw new Error("Browser QA fixture refuses filesystem URLs."); },
      async invoke(command, args = {}) {
        log.push({ command, args: clone(args), at: new Date().toISOString() });
        switch (command) {
          case "get_model_provider_config": return clone(provider);
          case "list_available_models": return [{ id: provider.selectedModel, name: provider.selectedModel, providerId: provider.id, isLocal: true }];
          case "open_workspace": activeWorkspace = workspaceInfo(args.path); return clone(activeWorkspace);
          case "get_workspace_info": if (!activeWorkspace) throw new Error("Open a fixture workspace first."); return clone(activeWorkspace);
          case "list_workspace_files": return clone(files);
          case "read_workspace_file": return readFile(args.path);
          case "get_git_status": return { isRepo: true, branch: "fixture/patients", statusText: notice, changedFiles: [] };
          case "get_git_diff": return "";
          case "get_saved_runtime_session": {
            const saved = sessions[args.sessionId];
            if (!saved) throw new Error("No saved browser QA fixture with that ID.");
            return clone(saved);
          }
          case "get_tasks_for_session": return clone(sessions[args.sessionId]?.tasks ?? []);
          case "get_agent_statuses": return [];
          case "get_code_freshness_status": return { status: "fresh", desktopStartedAt: at, runtimeStartedAt: at, latestSourceModifiedAt: at, staleFiles: [], reason: notice, fixtureOnly: true };
          case "plugin:dialog|open": return projects[0].path;
          case "plugin:event|listen": return callbackId++;
          case "plugin:event|unlisten": return undefined;
          default: throw new Error(`Browser QA fixture blocked IPC mutation or unsupported command: ${command}`);
        }
      }
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };

    // Exercise public UI handlers. The app intentionally does not auto-restore
    // its last chat. Selecting Default first prevents Full Access auto-apply.
    let phase = "permissions";
    let permissionMenuOpened = false;
    let queued = false;
    const start = () => {
      const observer = new MutationObserver(schedule);
      const deadline = window.setTimeout(() => {
        if (!marker.ready) marker.error = `Fixture UI setup timed out in phase: ${phase}`;
        observer.disconnect();
      }, 15_000);
      function finish() { marker.ready = true; window.clearTimeout(deadline); observer.disconnect(); }
      function advance() {
        queued = false;
        if (document.querySelector(".app-error-boundary")) {
          marker.error = document.querySelector(".app-error-boundary")?.textContent ?? "App error boundary rendered.";
          observer.disconnect(); return;
        }
        if (phase === "permissions") {
          const access = document.querySelector(".composer-chip.access-chip");
          if (!access) return;
          if (/default|ask for approval/i.test(access.textContent ?? "")) phase = "session";
          else {
            const option = [...document.querySelectorAll(".access-option")].find(button => /^(default|ask for approval)$/i.test(button.textContent?.trim() ?? ""));
            if (option) option.click();
            else if (!permissionMenuOpened) { permissionMenuOpened = true; access.click(); }
            return;
          }
        }
        if (phase === "session") {
          if (state === "home") { finish(); return; }
          const button = [...document.querySelectorAll(".project-session-main")].find(item => item.textContent?.includes("Build patients page"));
          if (!button) return;
          marker.openedSession = true; phase = "workbench"; button.click(); return;
        }
        if (phase === "workbench") {
          if (!document.querySelector(".studio-workbench") || !document.querySelector(".studio-phase-card")) return;
          if (state !== "testing") { finish(); return; }
          phase = "tests";
        }
        if (phase === "tests") {
          const controls = [...document.querySelectorAll(".wb-view-toggle")];
          const test = controls.find(button => button.textContent?.trim() === "Test");
          if (!test) return;
          if (test.getAttribute("aria-pressed") !== "true") { test.click(); return; }
          const other = controls.find(button => ["Code", "Preview"].includes(button.textContent?.trim() ?? "") && button.getAttribute("aria-pressed") === "true");
          if (other) { other.click(); return; }
          if (document.querySelector(".wb-tests-panel")) finish();
        }
      }
      function schedule() { if (!queued) { queued = true; requestAnimationFrame(advance); } }
      observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "aria-pressed"] });
      schedule();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }, { state, theme, at, id, sessions, projects, recentSessions, provider, patientsBefore: PATIENTS_BEFORE.join("\n"), notice: NOTICE });

  return {
    state, theme, sessionId: id, fixtureOnly: true,
    async ready({ timeout = 20_000 } = {}) {
      await page.waitForFunction(() => window.__HIVO_STUDIO_FIXTURE__?.ready || window.__HIVO_STUDIO_FIXTURE__?.error, undefined, { timeout });
      const result = await page.evaluate(() => ({ ready: window.__HIVO_STUDIO_FIXTURE__?.ready, error: window.__HIVO_STUDIO_FIXTURE__?.error }));
      if (result.error) throw new Error(result.error);
      return result;
    },
    async inspect() { return page.evaluate(() => window.__HIVO_STUDIO_FIXTURE__); }
  };
}
