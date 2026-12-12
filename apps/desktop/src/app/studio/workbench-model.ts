import type { AgentRuntimeSession, PatchProposal, PreviewRecommendation, RuntimeProgressEvent, VerificationCheckStatus } from "@hivo/protocol";

export type WorkbenchView = "code" | "preview" | "test";
export type DiffRow = { kind: "added" | "removed" | "context" | "hunk"; text: string; oldLine: number | null; newLine: number | null };
export type DiffFile = { path: string; rows: DiffRow[]; added: number; removed: number };
export type WorkbenchFile = Omit<DiffFile, "added" | "removed"> & { added?: number; removed?: number; proposal?: { id: string; status: PatchProposal["status"]; title: string; artifact?: string } };
export const CODE_PAGE_SIZE = 500;
export const MAX_HIGHLIGHT_LINE_LENGTH = 2048;
export type CodePage = { rows: DiffRow[]; pageIndex: number; pageCount: number; totalRows: number; startRow: number; endRow: number };
export type CodeToken = { kind: "plain" | "keyword" | "string" | "number" | "comment"; text: string };
export function getCodePage(source: readonly (DiffRow | string)[], requestedPage: number): CodePage {
  const totalRows = source.length;
  const pageCount = Math.max(1, Math.ceil(totalRows / CODE_PAGE_SIZE));
  const pageIndex = Math.min(pageCount - 1, Math.max(0, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 0));
  const offset = pageIndex * CODE_PAGE_SIZE;
  const rows = source.slice(offset, offset + CODE_PAGE_SIZE).map((row, index): DiffRow => typeof row === "string"
    ? { kind: "context", text: row, oldLine: null, newLine: offset + index + 1 }
    : row);
  return { rows, pageIndex, pageCount, totalRows, startRow: totalRows ? offset + 1 : 0, endRow: offset + rows.length };
}

export function tokenizeCodeLine(text: string): CodeToken[] {
  // Minified and generated lines remain complete, but never enter the tokenizer.
  if (text.length > MAX_HIGHLIGHT_LINE_LENGTH) return [{ kind: "plain", text }];
  return text.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\/\/.*$|\b(?:import|export|from|return|const|let|function|async|await|if|else|type|interface|class|default|new|true|false|null|undefined)\b|\b\d+\b)/g).map(token => ({
    text: token,
    kind: /^['"`]/.test(token) ? "string" : token.startsWith("//") ? "comment" : /^\d+$/.test(token) ? "number" : /^(import|export|from|return|const|let|function|async|await|if|else|type|interface|class|default|new|true|false|null|undefined)$/.test(token) ? "keyword" : "plain"
  }));
}
export type SafePreview = { kind: "none" } | { kind: "file"; target: string } | { kind: "blocked"; reason: string } | { kind: "embedded"; url: string };
const views: WorkbenchView[] = ["code", "preview", "test"];

export function getSessionPreview(session: Pick<AgentRuntimeSession, "previewRecommendation" | "nextAction">): PreviewRecommendation | undefined {
  return session.previewRecommendation ?? (session.nextAction?.kind === "confirm_preview" || session.nextAction?.kind === "preview_ready" ? session.nextAction.preview : undefined);
}

export function toggleWorkbenchView(current: WorkbenchView[], view: WorkbenchView | "all"): WorkbenchView[] {
  if (view === "all") return current.length === views.length ? ["code"] : [...views];
  const next = current.includes(view) ? current.filter(item => item !== view) : [...current, view];
  return next.length ? views.filter(item => next.includes(item)) : current;
}

export function resolveSafePreview(preview?: PreviewRecommendation): SafePreview {
  if (!preview?.target) return { kind: "none" };
  if (preview.type === "file") return { kind: "file", target: preview.target };
  const blocked: SafePreview = { kind: "blocked", reason: "Embedded previews require an explicit local HTTP address. Hivo and runtime service ports are excluded." };
  // Inspect the original authority as well as URL's normalized result. URL accepts
  // numeric and hexadecimal host aliases that should not become implicit trust.
  if (/[\u0000-\u0020\u007f\\]/.test(preview.target) || !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(preview.target)) return blocked;
  try {
    const url = new URL(preview.target);
    if (url.protocol !== "http:" || url.username || url.password || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || ["1420", "4317"].includes(url.port)) return blocked;
    return { kind: "embedded", url: url.href };
  } catch { return blocked; }
}

function diffPath(value: string): string {
  let path = value.split("\t")[0].trim();
  if (path.startsWith('"')) {
    try { path = JSON.parse(path) as string; } catch { return ""; }
  }
  return path === "/dev/null" ? "" : path.replace(/^[ab]\//, "");
}

export function parseUnifiedDiff(diff: string): DiffFile[] {
  const result: DiffFile[] = [];
  let file: DiffFile | null = null;
  let oldPath = "";
  let oldLine = 0;
  let newLine = 0;
  let oldRemaining = 0;
  let newRemaining = 0;
  let inHunk = false;
  const finish = () => { if (file?.path) result.push(file); file = null; inHunk = false; };
  for (const line of diff.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("diff --git ")) { finish(); oldPath = ""; continue; }
    if (!inHunk && line.startsWith("--- ")) { if (file) finish(); oldPath = diffPath(line.slice(4)); continue; }
    if (!inHunk && line.startsWith("+++ ")) { file = { path: diffPath(line.slice(4)) || oldPath, rows: [], added: 0, removed: 0 }; continue; }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk && file) {
      oldLine = Number(hunk[1]); newLine = Number(hunk[3]); inHunk = true;
      oldRemaining = Number(hunk[2] ?? 1); newRemaining = Number(hunk[4] ?? 1);
      file.rows.push({ kind: "hunk", text: line, oldLine: null, newLine: null });
    } else if (inHunk && file && line.startsWith("+")) {
      file.rows.push({ kind: "added", text: line.slice(1), oldLine: null, newLine: newLine++ }); file.added++; newRemaining--;
    } else if (inHunk && file && line.startsWith("-")) {
      file.rows.push({ kind: "removed", text: line.slice(1), oldLine: oldLine++, newLine: null }); file.removed++; oldRemaining--;
    } else if (inHunk && file && line.startsWith(" ")) {
      file.rows.push({ kind: "context", text: line.slice(1), oldLine: oldLine++, newLine: newLine++ });
      oldRemaining--; newRemaining--;
    }
    if (inHunk && oldRemaining <= 0 && newRemaining <= 0) inHunk = false;
  }
  finish();
  return result;
}

function normalizePath(path: string): string { return path.replace(/\\/g, "/").replace(/^\.\//, "").trim(); }

export function collectWorkbenchFiles(proposals: PatchProposal[], events: RuntimeProgressEvent[]): WorkbenchFile[] {
  const files = new Map<string, WorkbenchFile>();
  for (const proposal of proposals) {
    const diffs = parseUnifiedDiff(proposal.unifiedDiff);
    const paths = new Set([...proposal.filesChanged.map(item => item.path), ...diffs.map(item => item.path), ...(proposal.artifacts ?? []).map(item => item.path)]);
    for (const rawPath of paths) {
      const path = normalizePath(rawPath);
      if (!path) continue;
      const diff = diffs.find(item => normalizePath(item.path) === path);
      files.set(path, {
        path, rows: diff?.rows ?? [], added: diff?.rows.length ? diff.added : undefined, removed: diff?.rows.length ? diff.removed : undefined,
        proposal: { id: proposal.id, status: proposal.status, title: proposal.title, artifact: proposal.artifacts?.find(item => normalizePath(item.path) === path)?.content }
      });
    }
  }
  for (const event of events) for (const rawPath of event.targetFiles) {
    const path = normalizePath(rawPath);
    if (path && !files.has(path)) files.set(path, { path, rows: [] });
  }
  return [...files.values()];
}

/** Every saved version of each file, oldest first, one per patch proposal that touched it. */
export function collectFileVersions(proposals: PatchProposal[]): Map<string, WorkbenchFile[]> {
  const result = new Map<string, WorkbenchFile[]>();
  for (const proposal of proposals) {
    for (const file of collectWorkbenchFiles([proposal], [])) {
      const list = result.get(file.path) ?? [];
      list.push(file);
      result.set(file.path, list);
    }
  }
  return result;
}

export type TurnFile = { path: string; added?: number; removed?: number; status: PatchProposal["status"]; proposalId: string };

/** Files changed by proposals created during one conversation turn (from a user message up to the next one). */
export function filesForTurn(proposals: PatchProposal[], turnStart: string, turnEnd?: string): TurnFile[] {
  const out = new Map<string, TurnFile>();
  for (const proposal of proposals) {
    if (proposal.createdAt < turnStart || (turnEnd && proposal.createdAt >= turnEnd)) continue;
    for (const file of collectWorkbenchFiles([proposal], [])) {
      out.set(file.path, { path: file.path, added: file.added, removed: file.removed, status: proposal.status, proposalId: proposal.id });
    }
  }
  return [...out.values()];
}

export function followAgentFile(files: WorkbenchFile[], events: RuntimeProgressEvent[], selected: string | null, following: boolean): string | null {
  if (following) {
    for (let index = events.length - 1; index >= 0; index--) {
      const path = events[index].targetFiles.map(normalizePath).find(candidate => files.some(file => file.path === candidate));
      if (path) return path;
    }
  }
  return files.some(file => file.path === selected) ? selected : files[0]?.path ?? null;
}

export function summarizeChecks(checks: Array<{ status: VerificationCheckStatus }>) {
  const counts = { total: checks.length, passed: 0, failed: 0, not_run: 0, unavailable: 0, pending: 0, running: 0, skipped: 0 };
  for (const check of checks) counts[check.status]++;
  return counts;
}
