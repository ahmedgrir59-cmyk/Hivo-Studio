import { useState } from "react";
import type { AgentRuntimeSession } from "@hivo/protocol";
import type { SystemResourceSnapshot } from "../../lib/tauri";
import ThoughtLine from "./ThoughtLine";
import { useLocale } from "./locale";
import { useDismiss } from "./useDismiss";
import { Activity, Check, ChevronDown, ChevronRight, Circle, CircleAlert, FileDiff, LoaderCircle, Zap } from "lucide-react";
import { currentExecutionActivity, displayTasks, sessionIndicator, stepEvidence, STAGE_LABELS } from "./studio-state";

export function SessionSignal({ status }: { status: string }) {
  const indicator = sessionIndicator(status);
  if (indicator === "idle") return null;
  return <span className={`studio-session-signal is-${indicator}`} title={status.replaceAll("_", " ")}>
    {indicator === "working" ? <Zap size={13} /> : indicator === "approval" ? "Approval" : indicator === "failed" ? <CircleAlert size={13} /> : <span className="studio-complete-dot" />}
  </span>;
}

/** Single, nested disclosure of actual runtime tasks. Never infer completion from a display plan. */
export function StudioPhaseCard({ session, onDetails, onChanges }: {
  session: AgentRuntimeSession; onDetails: () => void; onChanges: () => void;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [openedStepId, setOpenedStepId] = useState<string | null>(null);
  const tasks = displayTasks(session);
  const completed = tasks.filter((task) => task.status === "done").length;
  const current = tasks.find((task) => task.status === "in_progress");
  const stage = STAGE_LABELS[session.lifecycleStage] ?? "Working";
  const changed = new Set(session.patchProposals.flatMap((patch) => patch.filesChanged.map((file) => file.path))).size;
  const activity = currentExecutionActivity(session.status, current?.title, session.progressEvents, stage);
  const thoughtSteps = session.progressEvents.map((event) => event.summary?.trim() ?? "").filter(Boolean).slice(-12);
  return <section className="studio-phase-card" aria-label="Execution steps">
    <button className="studio-phase-summary" onClick={() => { setExpanded(!expanded); setOpenedStepId(null); }} aria-expanded={expanded} type="button">
      {session.status === "running" ? <LoaderCircle size={17} className="spin-icon" aria-label="Running" /> : session.status === "completed" ? <Check size={17} /> : session.status === "needs_approval" ? <CircleAlert size={17} /> : <Circle size={17} />}
      <span><strong>Execution steps · {stage}</strong><small>{tasks.length ? `${completed} / ${tasks.length} completed` : "Waiting for task details"}</small></span>
      <ChevronDown size={16} className={expanded ? "studio-chevron-open" : ""} />
    </button>
    {!expanded && (session.status === "running" || thoughtSteps.length > 0) ? (
      <ThoughtLine
        label={session.status === "running" ? (activity || t("Working…")) : t("Thinking…")}
        doneLabel={t("Thought for")}
        steps={thoughtSteps}
        working={session.status === "running"}
        fontSize={14}
        glyphColor="var(--studio-amber)"
        className="studio-thought-line"
      />
    ) : null}
    {expanded ? <div className="studio-phase-body">
      {tasks.length ? <ol className="studio-task-list">{tasks.map((task) => {
        const planDetail = session.plan?.steps.find((planned) => planned.id === task.id)?.detail;
        const evidence = stepEvidence(task.title, session.progressEvents);
        const open = openedStepId === task.id;
        return <li key={task.id} className={`is-${task.status}`}>
          <button className="studio-step-toggle" type="button" aria-expanded={open} onClick={() => setOpenedStepId(open ? null : task.id)}>
            <span className="studio-task-mark">{task.status === "done" ? <Check size={13} /> : task.status === "in_progress" ? <LoaderCircle size={13} className="spin-icon" /> : task.status === "blocked" ? <CircleAlert size={13} /> : <Circle size={12} />}</span>
            <span>{task.title}</span>
            <ChevronRight size={13} className={open ? "studio-step-open" : ""} />
          </button>
          {open ? <div className="studio-step-detail">
            {evidence ? <>
              <p>{evidence.summary}</p>
              {evidence.targetFiles?.length ? <small>Files: {evidence.targetFiles.join(", ")}</small> : null}
              {evidence.createdAt ? <small>Recorded: {new Date(evidence.createdAt).toLocaleTimeString()}</small> : null}
            </> : <>
              <p>{planDetail || "No step-specific execution evidence has been recorded yet."}</p>
              {planDetail ? <small>Planned action, not proof of completion</small> : null}
            </>}
          </div> : null}
        </li>;
      })}</ol> : <p className="studio-phase-empty">The execution checklist will appear when Hivo reports its plan.</p>}
      {activity ? <div className="studio-current-step"><Zap size={13} /><span>{activity}</span></div> : null}
      <div className="studio-phase-links">
        <button onClick={onChanges} type="button"><FileDiff size={15} /><span>Changes{changed ? ` · ${changed} files` : ""}</span></button>
        <button onClick={onDetails} type="button"><span>Activity & evidence</span><ChevronRight size={14} /></button>
      </div>
    </div> : null}
  </section>;
}

export function StudioResources({ session, snapshot, gpu, onOpenChart }: { session: AgentRuntimeSession | null; snapshot: SystemResourceSnapshot | null; gpu?: { available: boolean; usage?: number | null; vramUsed?: number | null; vramTotal?: number | null } | null; onOpenChart?: () => void }) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  useDismiss(expanded, "[data-resources-popover]", () => setExpanded(false));
  const toGb = (value: number) => (value / (1024 ** 3)).toFixed(1);
  const cpu = snapshot ? `${Math.round(snapshot.cpuUsage)}%` : "—";
  const ram = snapshot ? `${toGb(snapshot.memoryUsed)}/${toGb(snapshot.memoryTotal)} GB` : "—";
  const disk = snapshot ? `${toGb(snapshot.diskUsed)}/${toGb(snapshot.diskTotal)} GB` : "—";
  return <div className="studio-resources-wrap" data-resources-popover>
    {expanded ? <div className="studio-resource-details" role="status">
      {snapshot ? <>
        <strong>{t("Device readings")}</strong>
        <dl className="studio-resource-list">
          <div><dt>CPU</dt><dd>{cpu}</dd></div>
          <div><dt>RAM</dt><dd>{ram}</dd></div>
          <div><dt>GPU</dt><dd>{gpu?.usage != null ? `${Math.round(gpu.usage)}%` : "—"}</dd></div>
          <div><dt>VRAM</dt><dd>{gpu?.vramUsed != null ? `${toGb(gpu.vramUsed)}${gpu.vramTotal ? `/${toGb(gpu.vramTotal)}` : ""} GB` : "—"}</dd></div>
          <div><dt>Disk</dt><dd>{disk}</dd></div>
        </dl>
        <p>{snapshot.diskMount}</p>
      </> : <>
        <strong>{t("Device telemetry is not connected")}</strong>
        <p>{t("This runtime does not report CPU, memory, GPU or disk readings. No estimated readings are displayed.")}</p>
      </>}
      {onOpenChart ? <button type="button" className="studio-resource-chart-link" onClick={onOpenChart}>{t("Open live usage chart")}</button> : null}
      {session?.providerTelemetry ? <p>Provider requests: {session.providerTelemetry.realProviderRequestCount} · Errors: {session.providerTelemetry.providerFailureCount}</p> : null}
    </div> : null}
    <button className="studio-resources studio-resources-icon" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} type="button" title={snapshot ? t("Live device readings") : t("Device readings unavailable")} aria-label={snapshot ? t("Live device readings") : t("Device readings unavailable")}>
      <Activity size={16} strokeWidth={1.8} />
      <i className={snapshot ? "is-live" : ""} aria-hidden="true" />
    </button>
  </div>;
}
