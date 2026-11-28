import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AgentRuntimeSession, PatchProposal, RuntimeProgressEvent } from "@hivo/protocol";
import { StudioWorkbench } from "../StudioWorkbench";
import {
  collectWorkbenchFiles, followAgentFile, getSessionPreview, parseUnifiedDiff, resolveSafePreview,
  summarizeChecks, toggleWorkbenchView, getCodePage, tokenizeCodeLine, type DiffRow
} from "../workbench-model";

test("views are independent and the final visible view cannot be removed", () => {
  assert.deepEqual(toggleWorkbenchView(["code", "preview"], "code"), ["preview"]);
  assert.deepEqual(toggleWorkbenchView(["preview"], "preview"), ["preview"]);
  assert.deepEqual(toggleWorkbenchView(["preview"], "test"), ["preview", "test"]);
  assert.deepEqual(toggleWorkbenchView(["preview"], "all"), ["code", "preview", "test"]);
  assert.deepEqual(toggleWorkbenchView(["code", "preview", "test"], "all"), ["code"]);
});

test("only explicit loopback HTTP previews can be embedded", () => {
  for (const target of ["http://localhost:3000", "http://127.0.0.1:5173/a", "http://[::1]:8080"]) {
    assert.equal(resolveSafePreview({ type: "url", target, description: "Preview" }).kind, "embedded");
  }
  for (const target of ["https://example.com", "http://example.com", "http://localhost.evil.test", "http://user:secret@localhost:3000", "http://127.0.0.1:1420", "http://localhost:4317", "javascript:alert(1)", "http://2130706433:3000", "http://127.0.0.1:3000\n"]) {
    assert.equal(resolveSafePreview({ type: "url", target, description: "Preview" }).kind, "blocked", target);
  }
  assert.equal(resolveSafePreview({ type: "file", target: "index.html", description: "Output" }).kind, "file");
  assert.equal(resolveSafePreview(undefined).kind, "none");
});

test("preview recommendations can come from either preview action without asserting server readiness", () => {
  const preview = { type: "url" as const, target: "http://localhost:3000", description: "Start the app", command: "npm run dev" };
  for (const kind of ["confirm_preview", "preview_ready"] as const) {
    const session = { nextAction: { kind, message: "Preview", preview } } as AgentRuntimeSession;
    assert.equal(getSessionPreview(session), preview);
    assert.equal(resolveSafePreview(getSessionPreview(session)).kind, "embedded");
  }
  const primary = { ...preview, target: "http://localhost:8080" };
  assert.equal(getSessionPreview({ previewRecommendation: primary, nextAction: { kind: "preview_ready", message: "Preview", preview } } as AgentRuntimeSession), primary);
  assert.equal(getSessionPreview({ nextAction: { kind: "approve_commands", message: "Approval required" } } as AgentRuntimeSession), undefined);
});

const diff = "diff --git a/src/App.tsx b/src/App.tsx\n--- a/src/App.tsx\n+++ b/src/App.tsx\n@@ -7,2 +7,2 @@\n-old\n+new\n context\ndiff --git a/old.ts b/old.ts\n--- a/old.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone\n";

test("patch parsing keeps real line numbers and per-file additions and removals", () => {
  const files = parseUnifiedDiff(diff);
  assert.equal(files.length, 2);
  assert.equal(files[0].path, "src/App.tsx");
  assert.deepEqual(files[0].rows.filter(row => row.kind !== "hunk"), [
    { kind: "removed", text: "old", oldLine: 7, newLine: null },
    { kind: "added", text: "new", oldLine: null, newLine: 7 },
    { kind: "context", text: "context", oldLine: 8, newLine: 8 }
  ]);
  assert.equal(files[0].added, 1);
  assert.equal(files[0].removed, 1);
  assert.equal(files[1].path, "old.ts");
  assert.equal(files[1].removed, 1);
});

test("plain multi-file unified patches keep headers separate from changed source", () => {
  const files = parseUnifiedDiff("--- a/one.txt\n+++ b/one.txt\n@@ -1 +1 @@\n--- literal text\n+++ literal text\n--- a/two.txt\n+++ b/two.txt\n@@ -0,0 +1 @@\n+second\n");
  assert.deepEqual(files.map(file => file.path), ["one.txt", "two.txt"]);
  assert.equal(files[0].rows[1].text, "-- literal text");
  assert.equal(files[0].rows[2].text, "++ literal text");
  assert.equal(files[1].added, 1);
});

const patch = { id: "p1", status: "proposed", title: "Edit", unifiedDiff: diff, filesChanged: [{ path: "src/App.tsx", changeType: "modify", explanation: "Edit" }], artifacts: [{ path: "new.ts", content: "export {};" }] } as PatchProposal;
const events = [{ id: "e1", targetFiles: ["src/App.tsx"] }, { id: "e2", targetFiles: ["new.ts"] }] as RuntimeProgressEvent[];

test("files come from actual patch and progress records and following stops on manual selection", () => {
  const files = collectWorkbenchFiles([patch], events);
  assert.deepEqual(files.map(file => file.path), ["src/App.tsx", "old.ts", "new.ts"]);
  assert.equal(files[2].proposal?.artifact, "export {};");
  assert.equal(followAgentFile(files, events, "src/App.tsx", true), "new.ts");
  assert.equal(followAgentFile(files, events, "src/App.tsx", false), "src/App.tsx");
  assert.equal(followAgentFile([], [], null, true), null);
});

test("missing patch hunks preserve unknown change counts instead of zero", () => {
  const files = collectWorkbenchFiles([patch], [{ targetFiles: ["seen-only.ts"] }] as RuntimeProgressEvent[]);
  assert.equal(files.find(file => file.path === "src/App.tsx")?.added, 1);
  assert.equal(files.find(file => file.path === "new.ts")?.added, undefined);
  assert.equal(files.find(file => file.path === "new.ts")?.removed, undefined);
  assert.equal(files.find(file => file.path === "seen-only.ts")?.added, undefined);
});

test("verification counts preserve unavailable, pending and not-run checks", () => {
  const counts = summarizeChecks([
    { status: "passed" }, { status: "failed" }, { status: "not_run" },
    { status: "unavailable" }, { status: "pending" }, { status: "running" }, { status: "skipped" }
  ]);
  assert.deepEqual(counts, { total: 7, passed: 1, failed: 1, not_run: 1, unavailable: 1, pending: 1, running: 1, skipped: 1 });
  assert.equal(summarizeChecks([]).passed, 0);
});

test("the code view bounds rendered rows and exposes the full file range", () => {
  const content = Array.from({ length: 1205 }, (_, index) => `const value${index + 1} = ${index + 1};`).join("\n");
  const session: Partial<AgentRuntimeSession> = {
    id: "large-code", status: "completed", progressEvents: [],
    patchProposals: [{ ...patch, unifiedDiff: "", filesChanged: [{ path: "large.ts", changeType: "create", explanation: "File" }], artifacts: [{ path: "large.ts", content }] }]
  };
  const markup = renderToStaticMarkup(createElement(StudioWorkbench, {
    session: session as AgentRuntimeSession, workspacePath: "/workspace/project", readFile: async () => "",
    onOpenExternalPreview() {}, onShowDetails() {}, onHide() {}, expanded: false, onToggleExpanded() {}
  }));
  assert.equal((markup.match(/class="wb-code-line /g) ?? []).length, 500);
  assert.ok(markup.includes("Lines 1–500 of 1,205"));
  assert.ok(markup.includes('aria-label="Next code page"'));
});

test("code pagination exposes every source line once with original line numbers", () => {
  const lines = Array.from({ length: 1205 }, (_, index) => `line ${index + 1}`);
  const pages = [0, 1, 2].map(index => getCodePage(lines, index));
  assert.deepEqual(pages.map(page => page.rows.length), [500, 500, 205]);
  assert.deepEqual(pages.map(page => [page.startRow, page.endRow]), [[1, 500], [501, 1000], [1001, 1205]]);
  assert.equal(pages[1].rows[0].newLine, 501);
  assert.equal(pages[2].rows.at(-1)?.newLine, 1205);
  assert.deepEqual(pages.flatMap(page => page.rows.map(row => row.text)), lines);
  assert.equal(getCodePage(lines, 99).pageIndex, 2);
  assert.equal(getCodePage(lines, -1).pageIndex, 0);
  assert.equal(getCodePage([], 5).rows.length, 0);
});

test("paginated diff rows retain their original old and new line references", () => {
  const rows: DiffRow[] = Array.from({ length: 502 }, (_, index) => ({
    kind: index % 2 ? "removed" : "added", text: `change ${index}`,
    oldLine: index % 2 ? index + 700 : null, newLine: index % 2 ? null : index + 900
  }));
  const page = getCodePage(rows, 1);
  assert.deepEqual(page.rows, rows.slice(500));
  assert.equal(page.rows[0]?.newLine, 1400);
  assert.equal(page.rows[1]?.oldLine, 1201);
});

test("pathologically long source lines stay complete without creating syntax tokens", () => {
  const longLine = `const longValue = '${"\\'".repeat(50_000)}`;
  const longTokens = tokenizeCodeLine(longLine);
  assert.equal(longTokens.length, 1);
  assert.equal(longTokens[0].kind, "plain");
  assert.ok(longTokens[0].text === longLine, "the long line must remain complete");
  const shortLine = "const value = 'hello'; // comment";
  const tokens = tokenizeCodeLine(shortLine);
  assert.equal(tokens.map(token => token.text).join(""), shortLine);
  assert.ok(tokens.some(token => token.kind === "keyword" && token.text === "const"));
  assert.ok(tokens.some(token => token.kind === "comment" && token.text === "// comment"));
});
