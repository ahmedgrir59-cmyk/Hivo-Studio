import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { AgentRuntimeSession, VerificationCheckStatus } from "@hivo/protocol";
import {
  AlertCircle, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Code2, ExternalLink,
  Copy, Download, FileText, Eye, EyeOff, FileCode2, FlaskConical, Folder, Info, Layers3,
  LoaderCircle, LockKeyhole, Maximize2, Minimize2, Monitor, RefreshCw, XCircle
} from "lucide-react";
import { collectFileVersions, collectWorkbenchFiles, followAgentFile, getCodePage, getSessionPreview, MAX_HIGHLIGHT_LINE_LENGTH, resolveSafePreview, summarizeChecks, tokenizeCodeLine, toggleWorkbenchView, type DiffRow, type WorkbenchView } from "./workbench-model";
import { useLocale } from "./locale";

export type StudioWorkbenchProps = {
  session: AgentRuntimeSession;
  workspacePath: string;
  readFile: (path: string) => Promise<string>;
  onOpenExternalPreview: () => void;
  onShowDetails: () => void;
  onHide: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  openViewRequest?: { view: WorkbenchView; sequence: number; sessionId: string; path?: string };
};

type DiskRead = { sessionId: string; workspacePath: string; path: string; content?: string; error?: string; loading: boolean };
const statusLabels: Record<VerificationCheckStatus, string> = {
  passed: "Passed", failed: "Failed", running: "Running", pending: "Pending",
  not_run: "Not run", skipped: "Skipped", unavailable: "Unavailable"
};
const patchLabels = { proposed: "Proposed", approved: "Approved · not applied", apply_started: "Applying", applied: "Applied patch", apply_failed: "Apply failed", rejected: "Rejected" };

export function StudioWorkbench({ session, workspacePath, readFile, onOpenExternalPreview, onShowDetails, onHide, expanded, onToggleExpanded, openViewRequest }: StudioWorkbenchProps) {
  const { language, t } = useLocale();
  const [views, setViews] = useState<WorkbenchView[]>(["code", "preview"]);
  useEffect(() => {
    if (!openViewRequest || openViewRequest.sessionId !== session.id) return;
    const requested = openViewRequest.view;
    setViews(current => current.includes(requested) ? current : toggleWorkbenchView(current, requested));
    if (openViewRequest.path) { setSelection({ sessionId: session.id, path: openViewRequest.path, following: false }); setSource("changes"); setVersionPick({ path: openViewRequest.path, index: null }); }
  }, [openViewRequest, session.id]);
  const [versionPick, setVersionPick] = useState<{ path: string; index: number | null }>({ path: "", index: null });
  const [viewMode, setViewMode] = useState<"code" | "document">("code");
  const [copied, setCopied] = useState(false);
  const [selection, setSelection] = useState<{ sessionId: string; path: string | null; following: boolean }>({ sessionId: session.id, path: null, following: true });
  const [source, setSource] = useState<"changes" | "disk">("changes");
  const [disk, setDisk] = useState<DiskRead | null>(null);
  const [diskRefresh, setDiskRefresh] = useState(0);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const [loadedFrame, setLoadedFrame] = useState<string | null>(null);
  const [failedFrame, setFailedFrame] = useState<string | null>(null);
  const [codePageSelection, setCodePageSelection] = useState({ context: "", index: 0 });
  const codePanelId = useId();
  const codeScroll = useRef<HTMLDivElement>(null);
  const reader = useRef(readFile);
  reader.current = readFile;
  const files = useMemo(() => collectWorkbenchFiles(session.patchProposals, session.progressEvents), [session.patchProposals, session.progressEvents]);
  const following = selection.sessionId !== session.id || selection.following;
  const selectedPath = followAgentFile(files, session.progressEvents, selection.sessionId === session.id ? selection.path : null, following);
  const versionMap = useMemo(() => collectFileVersions(session.patchProposals), [session.patchProposals]);
  const versions = (selectedPath ? versionMap.get(selectedPath) : undefined) ?? [];
  const pickedIndex = versionPick.path === selectedPath && versionPick.index !== null && versionPick.index < versions.length ? versionPick.index : versions.length - 1;
  const latestFile = files.find(item => item.path === selectedPath);
  const file = versions.length && latestFile ? versions[pickedIndex] ?? latestFile : latestFile;
  const hasProposedContent = Boolean(file?.rows.length || file?.proposal?.artifact !== undefined);
  const showingChanges = source === "changes" && hasProposedContent;
  const appliedRevision = session.patchProposals.map(item => `${item.id}:${item.status}:${item.appliedAt ?? ""}`).join("|");
  const previewRecommendation = getSessionPreview(session);
  const safePreview = resolveSafePreview(previewRecommendation);
  const previewUrl = safePreview.kind === "embedded" ? safePreview.url : null;
  const frameKey = `${session.id}:${previewUrl}:${previewRefresh}`;
  const sessionActive = ["created", "restored", "running", "needs_approval"].includes(session.status);
  const verification = session.verificationResult;
  const counts = summarizeChecks(verification?.checks ?? []);

  useEffect(() => {
    let cancelled = false;
    if (!selectedPath || showingChanges) return () => { cancelled = true; };
    const identity = { sessionId: session.id, workspacePath, path: selectedPath };
    setDisk({ ...identity, loading: true });
    void reader.current(selectedPath).then(content => {
      if (!cancelled) setDisk({ ...identity, loading: false, content });
    }).catch((error: unknown) => {
      if (!cancelled) setDisk({ ...identity, loading: false, error: error instanceof Error ? error.message : "The workspace file could not be read." });
    });
    return () => { cancelled = true; };
  }, [selectedPath, session.id, workspacePath, showingChanges, appliedRevision, diskRefresh]);

  const currentDisk = disk?.sessionId === session.id && disk.workspacePath === workspacePath && disk.path === selectedPath ? disk : null;
  const diffRows = showingChanges && file?.rows.length ? file.rows : undefined;
  const rawCodeContent = showingChanges ? file?.proposal?.artifact : currentDisk?.content;
  // Split text once per content change; allocate row objects and syntax tokens
  // only for the visible page rather than for every line on each progress event.
  const codeSource = useMemo<readonly (DiffRow | string)[]>(() => diffRows ?? (rawCodeContent === undefined ? [] : rawCodeContent.split("\n")), [diffRows, rawCodeContent]);
  const codeContext = JSON.stringify([session.id, workspacePath, selectedPath, showingChanges ? "changes" : "disk"]);
  const requestedCodePage = codePageSelection.context === codeContext ? codePageSelection.index : 0;
  const codePage = useMemo(() => getCodePage(codeSource, requestedCodePage), [codeSource, requestedCodePage]);
  const codeReady = Boolean(file && (showingChanges || (currentDisk && !currentDisk.loading && !currentDisk.error)));
  const hasPlainLongLines = codePage.rows.some(row => row.text.length > MAX_HIGHLIGHT_LINE_LENGTH);

  useEffect(() => {
    setCodePageSelection({ context: codeContext, index: 0 });
    codeScroll.current?.scrollTo({ top: 0, left: 0 });
  }, [codeContext]);

  function changeCodePage(index: number) {
    setCodePageSelection({ context: codeContext, index });
    codeScroll.current?.scrollTo({ top: 0, left: 0 });
  }

  const isDocFile = Boolean(selectedPath && /\.(md|mdx|markdown|txt)$/i.test(selectedPath));
  const exportText = diffRows ? diffRows.map(row => `${row.kind === "added" ? "+" : row.kind === "removed" ? "-" : row.kind === "hunk" ? "" : " "}${row.text}`).join("\n") : rawCodeContent;
  const exportName = (selectedPath?.split("/").at(-1) ?? "file") + (diffRows ? ".diff" : "");
  async function copyExport() {
    if (exportText === undefined) return;
    try { await navigator.clipboard.writeText(exportText); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { /* clipboard unavailable */ }
  }
  function downloadExport() {
    if (exportText === undefined) return;
    const url = URL.createObjectURL(new Blob([exportText], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = exportName; document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function selectFile(path: string) { setSelection({ sessionId: session.id, path, following: false }); }

  return (
    <section className={`studio-workbench${expanded ? " is-expanded" : ""}`} aria-label={t("Workspace")}>
      <header className="wb-header">
        <h2><Layers3 size={23} strokeWidth={1.7} />{t("Workspace")}</h2>
        <div className="wb-header-actions">
          <button type="button" className="wb-quiet-button" onClick={onToggleExpanded} title={t(expanded ? "Restore workspace size" : "Expand workspace")} aria-label={t(expanded ? "Restore workspace size" : "Expand workspace")}>
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}<span>{t(expanded ? "Restore" : "Expand")}</span>
          </button>
          <button type="button" className="wb-quiet-button" onClick={onHide} title={t("Hide workspace")}><EyeOff size={18} /><span>{t("Hide")}</span></button>
        </div>
      </header>
      <div className="wb-view-controls" role="group" aria-label={t("Visible workspace panels")}>
        {(["code", "preview", "test"] as WorkbenchView[]).map(view => (
          <button key={view} type="button" className={`wb-view-toggle${views.includes(view) ? " is-selected" : ""}`} aria-pressed={views.includes(view)} onClick={() => setViews(current => toggleWorkbenchView(current, view))}>
            <span className="wb-check">{views.includes(view) && <Check size={12} strokeWidth={3} />}</span>{t(view === "code" ? "Code" : view === "preview" ? "Preview" : "Test")}
          </button>
        ))}
        <button type="button" className={`wb-view-toggle wb-view-all${views.length === 3 ? " is-selected" : ""}`} aria-pressed={views.length === 3} onClick={() => setViews(current => toggleWorkbenchView(current, "all"))}><Layers3 size={16} />{t("All")}</button>
      </div>

      <div className={`wb-panels wb-panels-${views.length}`}>
        {views.includes("code") && <section className="wb-code-panel" aria-label={t("Code viewer")}>
          <div className="wb-file-tabs" role="tablist" aria-label={t("Workspace files")}>
            {files.length ? files.map((item, index) => <button type="button" role="tab" id={`${codePanelId}-tab-${index}`} aria-controls={codePanelId} aria-selected={item.path === selectedPath} tabIndex={item.path === selectedPath ? 0 : -1} className={`wb-file-tab${item.path === selectedPath ? " is-active" : ""}`} title={item.path} key={item.path} onClick={() => selectFile(item.path)} onKeyDown={event => {
              const nextIndex = event.key === "ArrowRight" ? (index + 1) % files.length : event.key === "ArrowLeft" ? (index + files.length - 1) % files.length : event.key === "Home" ? 0 : event.key === "End" ? files.length - 1 : null;
              if (nextIndex === null) return;
              event.preventDefault(); selectFile(files[nextIndex].path);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
            }}><FileCode2 size={16} /><span>{item.path.split("/").at(-1)}</span>{item.proposal && <span className={`wb-file-mark ${item.proposal.status === "applied" ? "applied" : "proposed"}`} aria-label={t(patchLabels[item.proposal.status])} />}</button>) : <span className="wb-empty-tab"><Code2 size={17} />{t("Code")}</span>}
          </div>
          <div className="wb-file-toolbar">
            <div className="wb-file-path"><Folder size={15} /><span title={selectedPath ?? workspacePath}>{selectedPath ?? workspacePath.split(/[\\/]/).filter(Boolean).at(-1) ?? t("Workspace")}</span></div>
            <button type="button" role="switch" aria-checked={following} className="wb-follow" onClick={() => setSelection({ sessionId: session.id, path: selectedPath, following: !following })} title={t("Follow files named in agent progress")}><span className={`wb-switch${following ? " is-on" : ""}`} /><span>{t("Follow agent")}</span></button>
            {file?.added !== undefined && file.removed !== undefined && <span className="wb-diff-count"><span>+{file.added}</span><span>−{file.removed}</span></span>}
          </div>
          {file && <div className="wb-source-toolbar">
            <div className="wb-source-toggle" role="group" aria-label="Code source">
              {hasProposedContent && <button type="button" aria-pressed={showingChanges} onClick={() => setSource("changes")}>{t(file.proposal?.status === "applied" ? "Recorded patch" : "Proposed changes")}</button>}
              <button type="button" aria-pressed={!showingChanges} onClick={() => setSource("disk")}>{t("On disk")}</button>
            </div>
            {showingChanges && versions.length > 0 && <div className="wb-versions" role="group" aria-label={t("Saved versions")}>{versions.map((_, index) => <button key={index} type="button" className={`wb-version-chip${index === pickedIndex ? " is-active" : ""}`} aria-pressed={index === pickedIndex} onClick={() => selectedPath && setVersionPick({ path: selectedPath, index })}>v{index + 1}</button>)}</div>}
            {isDocFile && rawCodeContent !== undefined && !diffRows && <div className="wb-mode-toggle" role="group" aria-label={t("Display mode")}><button type="button" aria-pressed={viewMode === "code"} onClick={() => setViewMode("code")}><Code2 size={13} />{t("Code")}</button><button type="button" aria-pressed={viewMode === "document"} onClick={() => setViewMode("document")}><FileText size={13} />{t("Document")}</button></div>}
            <span className="wb-source-actions"><button className="wb-code-icon" type="button" disabled={exportText === undefined} onClick={() => void copyExport()} title={t(copied ? "Copied" : "Copy")} aria-label={t("Copy")}>{copied ? <Check size={14} /> : <Copy size={14} />}</button><button className="wb-code-icon" type="button" disabled={exportText === undefined} onClick={downloadExport} title={t("Download")} aria-label={t("Download")}><Download size={14} /></button></span>
            <span className="wb-source-status">{showingChanges ? file.proposal && t(patchLabels[file.proposal.status]) : t("Read only")}</span>
            {!showingChanges && <button className="wb-code-icon" type="button" onClick={() => setDiskRefresh(value => value + 1)} title="Reload file from disk" aria-label="Reload file from disk"><RefreshCw size={13} /></button>}
          </div>}
          <div className="wb-code-content" ref={codeScroll} id={codePanelId} role={file ? "tabpanel" : undefined} aria-labelledby={file ? `${codePanelId}-tab-${files.indexOf(file)}` : undefined} tabIndex={0} aria-label={t(showingChanges ? "Recorded patch content" : "Workspace file contents")}>
            {!file ? <WorkbenchEmpty icon={<Code2 size={30} />} title={t("Your changes will appear here")} detail={t("Files open as the agent reports its work. Select a file to pause following.")} />
              : !showingChanges && (!currentDisk || currentDisk.loading) ? <WorkbenchEmpty icon={<LoaderCircle className="wb-spin" size={26} />} title={t("Reading workspace file")} detail={file.path} />
              : !showingChanges && currentDisk?.error ? <WorkbenchEmpty icon={<AlertCircle size={27} />} title={t("File unavailable on disk")} detail={currentDisk.error} />
              : viewMode === "document" && isDocFile && rawCodeContent !== undefined && !diffRows ? <DocumentView text={rawCodeContent} />
              : <div className="wb-code-lines">{codePage.rows.map((row, index) => <div key={codePage.startRow + index} className={`wb-code-line is-${row.kind}`}><span className="wb-line-number" aria-hidden="true">{row.newLine ?? row.oldLine ?? ""}</span><span className="wb-line-sign" aria-hidden="true">{row.kind === "added" ? "+" : row.kind === "removed" ? "−" : ""}</span><code>{row.kind === "hunk" ? row.text : <HighlightedLine text={row.text} />}</code></div>)}</div>}
          </div>
          {codeReady && codePage.pageCount > 1 && <nav className="wb-code-pagination" aria-label={t("Code pages")}>
            <span aria-live="polite">{`${t(showingChanges && file?.rows.length ? "Diff rows" : "Lines")} ${codePage.startRow.toLocaleString(language === "ar" ? "ar-EG" : "en-US")}–${codePage.endRow.toLocaleString(language === "ar" ? "ar-EG" : "en-US")} ${t("of")} ${codePage.totalRows.toLocaleString(language === "ar" ? "ar-EG" : "en-US")}`}</span>
            <div><button type="button" aria-label={t("Previous code page")} disabled={codePage.pageIndex === 0} onClick={() => changeCodePage(codePage.pageIndex - 1)}><ChevronLeft size={13} />{t("Previous")}</button><span>{codePage.pageIndex + 1} / {codePage.pageCount}</span><button type="button" aria-label={t("Next code page")} disabled={codePage.pageIndex >= codePage.pageCount - 1} onClick={() => changeCodePage(codePage.pageIndex + 1)}>{t("Next")}<ChevronRight size={13} /></button></div>
          </nav>}
          {codeReady && hasPlainLongLines && <p className="wb-code-note">{t("Long lines use plain text; all content is preserved.")}</p>}
          {file && showingChanges && <footer className="wb-code-footer"><span>{t(file.rows.length ? "Unified diff · unchanged regions omitted" : "Proposal artifact · may differ from disk")}</span><button type="button" onClick={onShowDetails}>{t("Review details")}<ExternalLink size={12} /></button></footer>}
        </section>}

        {views.includes("preview") && <section className="wb-preview-panel" aria-label={t("Application preview")}>
          <header className="wb-panel-header"><h3><Eye size={18} />{t("Preview")}</h3><div className="wb-panel-actions">{safePreview.kind === "embedded" && <button type="button" title={t("Reload preview")} aria-label={t("Reload preview")} onClick={() => setPreviewRefresh(value => value + 1)}><RefreshCw size={15} /></button>}{(safePreview.kind === "embedded" || safePreview.kind === "file") && <button type="button" onClick={onOpenExternalPreview} title={t("Open preview externally")}><ExternalLink size={15} /><span>{t("Open")}</span></button>}</div></header>
          {previewUrl ? <>
            <div className="wb-preview-address"><Monitor size={15} /><span title={previewUrl}>{previewUrl.replace(/^http:\/\//, "")}</span><span className="wb-preview-availability" aria-live="polite">{t(failedFrame === frameKey ? "Unavailable" : loadedFrame === frameKey ? "Frame loaded · unverified" : "Connecting · unverified")}</span></div>
            <div className={`wb-preview-mode${sessionActive ? " is-readonly" : ""}`}>{sessionActive ? <LockKeyhole size={14} /> : <Monitor size={14} />}<span>{t(sessionActive ? "Agent working · view only" : "Interactive preview")}</span><span>{t("Application readiness is not verified")}</span></div>
            <div className="wb-frame-wrap"><div className="wb-frame-inner" inert={sessionActive || undefined}><iframe key={frameKey} src={previewUrl} title="Workspace application preview" sandbox="allow-scripts allow-forms allow-same-origin" referrerPolicy="no-referrer" tabIndex={sessionActive ? -1 : 0} onLoad={() => setLoadedFrame(frameKey)} onError={() => setFailedFrame(frameKey)} /></div>{sessionActive && <div className="wb-frame-shield" aria-hidden="true" />}</div>
          </> : safePreview.kind === "file" ? <WorkbenchEmpty icon={<FileCode2 size={31} />} title={t("File preview available")} detail={previewRecommendation?.description ?? safePreview.target}><code className="wb-preview-target">{safePreview.target}</code><button type="button" className="wb-primary-action" onClick={onOpenExternalPreview}>{t("Open file preview")}<ExternalLink size={15} /></button></WorkbenchEmpty>
            : safePreview.kind === "blocked" ? <WorkbenchEmpty icon={<LockKeyhole size={30} />} title={t("This preview cannot be embedded")} detail={safePreview.reason}><button type="button" className="wb-secondary-action" onClick={onShowDetails}>{t("View recommendation")}</button></WorkbenchEmpty>
            : <WorkbenchEmpty icon={<Monitor size={34} />} title={t("A space for what you’re building")} detail={t("When the agent provides a local preview address or output file, it will appear here.")} />}
          {previewRecommendation?.command && <div className="wb-preview-command"><Info size={14} /><span>{t("Suggested command")}: <code>{previewRecommendation.command}</code></span><button type="button" onClick={onShowDetails}>{t("Details")}</button></div>}
        </section>}

        {views.includes("test") && <section className="wb-tests-panel" aria-label={t("Verification results")}>
          <header className="wb-panel-header"><h3><FlaskConical size={19} />{t("Tests")}</h3><span className="wb-summary-label">{t("Summary")}</span></header>
          <div className="wb-test-availability"><Info size={14} /><span>{t("Browser action streaming is unavailable. Results below come from recorded verification checks.")}</span></div>
          {verification ? <>
            <div className="wb-test-summary" aria-live="polite"><span className={`wb-status is-${verification.status}`}><CheckStatus status={verification.status} />{t("Reported")} {t(statusLabels[verification.status]).toLocaleLowerCase()}</span><span>{counts.total} {t("recorded")} {t(counts.total === 1 ? "check" : "checks")}</span><button type="button" onClick={onShowDetails}>{t("Evidence")}<ExternalLink size={12} /></button></div>
            {verification.summary && <p className="wb-verification-summary">{verification.summary}</p>}
            {verification.truthStatus && verification.truthStatus !== "verified_passed" && <p className="wb-truth-note">{t("Verification evidence")}: {verification.truthStatus.replace(/_/g, " ")}</p>}
            {counts.total > 0 && <div className="wb-check-counts">{(Object.keys(statusLabels) as VerificationCheckStatus[]).filter(status => counts[status] > 0).map(status => <span key={status} className={`wb-status is-${status}`}><CheckStatus status={status} />{counts[status]} {statusLabels[status].toLowerCase()}</span>)}</div>}
            <div className="wb-check-list">{verification.checks.map((check, index) => <details key={check.id ?? `${check.name}-${index}`} className={`wb-check-row is-${check.status}`}><summary><CheckStatus status={check.status} /><strong>{check.label ?? check.name}</strong><span className={`wb-status-pill is-${check.status}`}>{statusLabels[check.status]}</span><ChevronDown size={15} /></summary><div className="wb-check-detail">{check.command && <code>{check.command}</code>}<p>{check.detail || check.summary || "No additional detail was recorded."}</p>{typeof check.exitCode === "number" && <span>Exit code: {check.exitCode}</span>}{check.completedAt && <span>Recorded: {new Date(check.completedAt).toLocaleString()}</span>}</div></details>)}</div>
            {!counts.total && <WorkbenchEmpty icon={<FlaskConical size={28} />} title={t("No individual checks recorded")} detail={t("The summary above is the only verification evidence available for this run.")} />}
          </> : <WorkbenchEmpty icon={<FlaskConical size={31} />} title={t("Verification has not been reported")} detail={t("Completed work is not a passing test. Actual check results will appear here when the runtime reports them.")} />}
        </section>}
      </div>
    </section>
  );
}

function WorkbenchEmpty({ icon, title, detail, children }: { icon: ReactNode; title: string; detail: string; children?: ReactNode }) {
  return <div className="wb-empty"><span className="wb-empty-icon">{icon}</span><strong>{title}</strong><p>{detail}</p>{children}</div>;
}

function CheckStatus({ status }: { status: VerificationCheckStatus }) {
  if (status === "passed") return <CheckCircle2 size={17} />;
  if (status === "failed") return <XCircle size={17} />;
  if (status === "running") return <LoaderCircle size={17} className="wb-spin" />;
  if (status === "unavailable") return <AlertCircle size={17} />;
  return <span className={`wb-status-circle is-${status}`} />;
}

const HighlightedLine = memo(function HighlightedLine({ text }: { text: string }) {
  return <>{tokenizeCodeLine(text).map((token, index) => token.kind === "plain" ? token.text : <span key={index} className={`wb-syntax-${token.kind}`}>{token.text}</span>)}</>;
});

function DocumentView({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={`l${blocks.length}`}>{list.map((item, i) => <li key={i}>{item}</li>)}</ul>); list = []; } };
  text.split("\n").forEach((raw, index) => {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) { list.push(bullet[1]); return; }
    flush();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) { const Tag = (`h${heading[1].length + 1}`) as "h2" | "h3" | "h4"; blocks.push(<Tag key={index}>{heading[2]}</Tag>); }
    else if (line.trim()) blocks.push(<p key={index}>{line}</p>);
  });
  flush();
  return <article className="wb-document">{blocks}</article>;
}
