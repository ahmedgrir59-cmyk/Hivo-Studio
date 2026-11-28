import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { AgentRuntimeSession, VerificationCheckStatus } from "@hivo/protocol";
import {
  AlertCircle, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Code2, ExternalLink,
  Eye, EyeOff, FileCode2, FlaskConical, Folder, Info, Layers3,
  LoaderCircle, LockKeyhole, Maximize2, Minimize2, Monitor, RefreshCw, XCircle
} from "lucide-react";
import { collectWorkbenchFiles, followAgentFile, getCodePage, getSessionPreview, MAX_HIGHLIGHT_LINE_LENGTH, resolveSafePreview, summarizeChecks, tokenizeCodeLine, toggleWorkbenchView, type DiffRow, type WorkbenchView } from "./workbench-model";

export type StudioWorkbenchProps = {
  session: AgentRuntimeSession;
  workspacePath: string;
  readFile: (path: string) => Promise<string>;
  onOpenExternalPreview: () => void;
  onShowDetails: () => void;
  onHide: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  openViewRequest?: { view: WorkbenchView; sequence: number; sessionId: string };
};

type DiskRead = { sessionId: string; workspacePath: string; path: string; content?: string; error?: string; loading: boolean };
const statusLabels: Record<VerificationCheckStatus, string> = {
  passed: "Passed", failed: "Failed", running: "Running", pending: "Pending",
  not_run: "Not run", skipped: "Skipped", unavailable: "Unavailable"
};
const patchLabels = { proposed: "Proposed", approved: "Approved · not applied", apply_started: "Applying", applied: "Applied patch", apply_failed: "Apply failed", rejected: "Rejected" };

export function StudioWorkbench({ session, workspacePath, readFile, onOpenExternalPreview, onShowDetails, onHide, expanded, onToggleExpanded, openViewRequest }: StudioWorkbenchProps) {
  const [views, setViews] = useState<WorkbenchView[]>(["code", "preview"]);
  useEffect(() => {
    if (!openViewRequest || openViewRequest.sessionId !== session.id) return;
    const requested = openViewRequest.view;
    setViews(current => current.includes(requested) ? current : toggleWorkbenchView(current, requested));
  }, [openViewRequest, session.id]);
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
  const file = files.find(item => item.path === selectedPath);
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

  function selectFile(path: string) { setSelection({ sessionId: session.id, path, following: false }); }

  return (
    <section className={`studio-workbench${expanded ? " is-expanded" : ""}`} aria-label="Workspace">
      <header className="wb-header">
        <h2><Layers3 size={23} strokeWidth={1.7} />Workspace</h2>
        <div className="wb-header-actions">
          <button type="button" className="wb-quiet-button" onClick={onToggleExpanded} title={expanded ? "Restore workspace size" : "Expand workspace"} aria-label={expanded ? "Restore workspace size" : "Expand workspace"}>
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}<span>{expanded ? "Restore" : "Expand"}</span>
          </button>
          <button type="button" className="wb-quiet-button" onClick={onHide} title="Hide workspace"><EyeOff size={18} /><span>Hide</span></button>
        </div>
      </header>
      <div className="wb-view-controls" role="group" aria-label="Visible workspace panels">
        {(["code", "preview", "test"] as WorkbenchView[]).map(view => (
          <button key={view} type="button" className={`wb-view-toggle${views.includes(view) ? " is-selected" : ""}`} aria-pressed={views.includes(view)} onClick={() => setViews(current => toggleWorkbenchView(current, view))}>
            <span className="wb-check">{views.includes(view) && <Check size={12} strokeWidth={3} />}</span>{view === "code" ? "Code" : view === "preview" ? "Preview" : "Test"}
          </button>
        ))}
        <button type="button" className={`wb-view-toggle wb-view-all${views.length === 3 ? " is-selected" : ""}`} aria-pressed={views.length === 3} onClick={() => setViews(current => toggleWorkbenchView(current, "all"))}><Layers3 size={16} />All</button>
      </div>

      <div className={`wb-panels wb-panels-${views.length}`}>
        {views.includes("code") && <section className="wb-code-panel" aria-label="Code viewer">
          <div className="wb-file-tabs" role="tablist" aria-label="Workspace files">
            {files.length ? files.map((item, index) => <button type="button" role="tab" id={`${codePanelId}-tab-${index}`} aria-controls={codePanelId} aria-selected={item.path === selectedPath} tabIndex={item.path === selectedPath ? 0 : -1} className={`wb-file-tab${item.path === selectedPath ? " is-active" : ""}`} title={item.path} key={item.path} onClick={() => selectFile(item.path)} onKeyDown={event => {
              const nextIndex = event.key === "ArrowRight" ? (index + 1) % files.length : event.key === "ArrowLeft" ? (index + files.length - 1) % files.length : event.key === "Home" ? 0 : event.key === "End" ? files.length - 1 : null;
              if (nextIndex === null) return;
              event.preventDefault(); selectFile(files[nextIndex].path);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
            }}><FileCode2 size={16} /><span>{item.path.split("/").at(-1)}</span>{item.proposal && <span className={`wb-file-mark ${item.proposal.status === "applied" ? "applied" : "proposed"}`} aria-label={patchLabels[item.proposal.status]} />}</button>) : <span className="wb-empty-tab"><Code2 size={17} />Code</span>}
          </div>
          <div className="wb-file-toolbar">
            <div className="wb-file-path"><Folder size={15} /><span title={selectedPath ?? workspacePath}>{selectedPath ?? workspacePath.split(/[\\/]/).filter(Boolean).at(-1) ?? "Workspace"}</span></div>
            <button type="button" role="switch" aria-checked={following} className="wb-follow" onClick={() => setSelection({ sessionId: session.id, path: selectedPath, following: !following })} title="Follow files named in agent progress"><span className={`wb-switch${following ? " is-on" : ""}`} /><span>Follow agent</span></button>
            {file?.added !== undefined && file.removed !== undefined && <span className="wb-diff-count"><span>+{file.added}</span><span>−{file.removed}</span></span>}
          </div>
          {file && <div className="wb-source-toolbar">
            <div className="wb-source-toggle" role="group" aria-label="Code source">
              {hasProposedContent && <button type="button" aria-pressed={showingChanges} onClick={() => setSource("changes")}>{file.proposal?.status === "applied" ? "Recorded patch" : "Proposed changes"}</button>}
              <button type="button" aria-pressed={!showingChanges} onClick={() => setSource("disk")}>On disk</button>
            </div>
            <span className="wb-source-status">{showingChanges ? file.proposal && patchLabels[file.proposal.status] : "Read only"}</span>
            {!showingChanges && <button className="wb-code-icon" type="button" onClick={() => setDiskRefresh(value => value + 1)} title="Reload file from disk" aria-label="Reload file from disk"><RefreshCw size={13} /></button>}
          </div>}
          <div className="wb-code-content" ref={codeScroll} id={codePanelId} role={file ? "tabpanel" : undefined} aria-labelledby={file ? `${codePanelId}-tab-${files.indexOf(file)}` : undefined} tabIndex={0} aria-label={showingChanges ? "Recorded patch content" : "Workspace file contents"}>
            {!file ? <WorkbenchEmpty icon={<Code2 size={30} />} title="Your changes will appear here" detail="Files open as the agent reports its work. Select a file to pause following." />
              : !showingChanges && (!currentDisk || currentDisk.loading) ? <WorkbenchEmpty icon={<LoaderCircle className="wb-spin" size={26} />} title="Reading workspace file" detail={file.path} />
              : !showingChanges && currentDisk?.error ? <WorkbenchEmpty icon={<AlertCircle size={27} />} title="File unavailable on disk" detail={currentDisk.error} />
              : <div className="wb-code-lines">{codePage.rows.map((row, index) => <div key={codePage.startRow + index} className={`wb-code-line is-${row.kind}`}><span className="wb-line-number" aria-hidden="true">{row.newLine ?? row.oldLine ?? ""}</span><span className="wb-line-sign" aria-hidden="true">{row.kind === "added" ? "+" : row.kind === "removed" ? "−" : ""}</span><code>{row.kind === "hunk" ? row.text : <HighlightedLine text={row.text} />}</code></div>)}</div>}
          </div>
          {codeReady && codePage.pageCount > 1 && <nav className="wb-code-pagination" aria-label="Code pages">
            <span aria-live="polite">{`${showingChanges && file?.rows.length ? "Diff rows" : "Lines"} ${codePage.startRow.toLocaleString("en-US")}–${codePage.endRow.toLocaleString("en-US")} of ${codePage.totalRows.toLocaleString("en-US")}`}</span>
            <div><button type="button" aria-label="Previous code page" disabled={codePage.pageIndex === 0} onClick={() => changeCodePage(codePage.pageIndex - 1)}><ChevronLeft size={13} />Previous</button><span>{codePage.pageIndex + 1} / {codePage.pageCount}</span><button type="button" aria-label="Next code page" disabled={codePage.pageIndex >= codePage.pageCount - 1} onClick={() => changeCodePage(codePage.pageIndex + 1)}>Next<ChevronRight size={13} /></button></div>
          </nav>}
          {codeReady && hasPlainLongLines && <p className="wb-code-note">Long lines use plain text; all content is preserved.</p>}
          {file && showingChanges && <footer className="wb-code-footer"><span>{file.rows.length ? "Unified diff · unchanged regions omitted" : "Proposal artifact · may differ from disk"}</span><button type="button" onClick={onShowDetails}>Review details<ExternalLink size={12} /></button></footer>}
        </section>}

        {views.includes("preview") && <section className="wb-preview-panel" aria-label="Application preview">
          <header className="wb-panel-header"><h3><Eye size={18} />Preview</h3><div className="wb-panel-actions">{safePreview.kind === "embedded" && <button type="button" title="Reload preview" aria-label="Reload preview" onClick={() => setPreviewRefresh(value => value + 1)}><RefreshCw size={15} /></button>}{(safePreview.kind === "embedded" || safePreview.kind === "file") && <button type="button" onClick={onOpenExternalPreview} title="Open preview externally"><ExternalLink size={15} /><span>Open</span></button>}</div></header>
          {previewUrl ? <>
            <div className="wb-preview-address"><Monitor size={15} /><span title={previewUrl}>{previewUrl.replace(/^http:\/\//, "")}</span><span className="wb-preview-availability" aria-live="polite">{failedFrame === frameKey ? "Unavailable" : loadedFrame === frameKey ? "Frame loaded · unverified" : "Connecting · unverified"}</span></div>
            <div className={`wb-preview-mode${sessionActive ? " is-readonly" : ""}`}>{sessionActive ? <LockKeyhole size={14} /> : <Monitor size={14} />}<span>{sessionActive ? "Agent working · view only" : "Interactive preview"}</span><span>Application readiness is not verified</span></div>
            <div className="wb-frame-wrap"><div className="wb-frame-inner" inert={sessionActive || undefined}><iframe key={frameKey} src={previewUrl} title="Workspace application preview" sandbox="allow-scripts allow-forms allow-same-origin" referrerPolicy="no-referrer" tabIndex={sessionActive ? -1 : 0} onLoad={() => setLoadedFrame(frameKey)} onError={() => setFailedFrame(frameKey)} /></div>{sessionActive && <div className="wb-frame-shield" aria-hidden="true" />}</div>
          </> : safePreview.kind === "file" ? <WorkbenchEmpty icon={<FileCode2 size={31} />} title="File preview available" detail={previewRecommendation?.description ?? safePreview.target}><code className="wb-preview-target">{safePreview.target}</code><button type="button" className="wb-primary-action" onClick={onOpenExternalPreview}>Open file preview<ExternalLink size={15} /></button></WorkbenchEmpty>
            : safePreview.kind === "blocked" ? <WorkbenchEmpty icon={<LockKeyhole size={30} />} title="This preview cannot be embedded" detail={safePreview.reason}><button type="button" className="wb-secondary-action" onClick={onShowDetails}>View recommendation</button></WorkbenchEmpty>
            : <WorkbenchEmpty icon={<Monitor size={34} />} title="A space for what you’re building" detail="When the agent provides a local preview address or output file, it will appear here." />}
          {previewRecommendation?.command && <div className="wb-preview-command"><Info size={14} /><span>Suggested command: <code>{previewRecommendation.command}</code></span><button type="button" onClick={onShowDetails}>Details</button></div>}
        </section>}

        {views.includes("test") && <section className="wb-tests-panel" aria-label="Verification results">
          <header className="wb-panel-header"><h3><FlaskConical size={19} />Tests</h3><span className="wb-summary-label">Summary</span></header>
          <div className="wb-test-availability"><Info size={14} /><span>Browser action streaming is unavailable. Results below come from recorded verification checks.</span></div>
          {verification ? <>
            <div className="wb-test-summary" aria-live="polite"><span className={`wb-status is-${verification.status}`}><CheckStatus status={verification.status} />Reported {statusLabels[verification.status].toLowerCase()}</span><span>{counts.total} recorded {counts.total === 1 ? "check" : "checks"}</span><button type="button" onClick={onShowDetails}>Evidence<ExternalLink size={12} /></button></div>
            {verification.summary && <p className="wb-verification-summary">{verification.summary}</p>}
            {verification.truthStatus && verification.truthStatus !== "verified_passed" && <p className="wb-truth-note">Verification evidence: {verification.truthStatus.replace(/_/g, " ")}</p>}
            {counts.total > 0 && <div className="wb-check-counts">{(Object.keys(statusLabels) as VerificationCheckStatus[]).filter(status => counts[status] > 0).map(status => <span key={status} className={`wb-status is-${status}`}><CheckStatus status={status} />{counts[status]} {statusLabels[status].toLowerCase()}</span>)}</div>}
            <div className="wb-check-list">{verification.checks.map((check, index) => <details key={check.id ?? `${check.name}-${index}`} className={`wb-check-row is-${check.status}`}><summary><CheckStatus status={check.status} /><strong>{check.label ?? check.name}</strong><span className={`wb-status-pill is-${check.status}`}>{statusLabels[check.status]}</span><ChevronDown size={15} /></summary><div className="wb-check-detail">{check.command && <code>{check.command}</code>}<p>{check.detail || check.summary || "No additional detail was recorded."}</p>{typeof check.exitCode === "number" && <span>Exit code: {check.exitCode}</span>}{check.completedAt && <span>Recorded: {new Date(check.completedAt).toLocaleString()}</span>}</div></details>)}</div>
            {!counts.total && <WorkbenchEmpty icon={<FlaskConical size={28} />} title="No individual checks recorded" detail="The summary above is the only verification evidence available for this run." />}
          </> : <WorkbenchEmpty icon={<FlaskConical size={31} />} title="Verification has not been reported" detail="Completed work is not a passing test. Actual check results will appear here when the runtime reports them." />}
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
