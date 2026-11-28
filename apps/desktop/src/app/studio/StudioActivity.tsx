import { useState } from "react";
import type { AgentRuntimeSession } from "@hivo/protocol";
import { Check, ChevronDown, ChevronRight, Circle, CircleAlert, FileDiff, LoaderCircle, Zap } from "lucide-react";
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
  const [expanded, setExpanded] = useState(false);
  const [openedStepId, setOpenedStepId] = useState<string | null>(null);
  const tasks = displayTasks(session);
  const completed = tasks.filter((task) => task.status === "done").length;
  const current = tasks.find((task) => task.status === "in_progress");
  const stage = STAGE_LABELS[session.lifecycleStage] ?? "Working";
  const changed = new Set(session.patchProposals.flatMap((patch) => patch.filesChanged.map((file) => file.path))).size;
  const activity = currentExecutionActivity(session.status, current?.title, session.progressEvents, stage);
  return <section className="studio-phase-card" aria-label="Execution steps">
    <button className="studio-phase-summary" onClick={() => { setExpanded(!expanded); setOpenedStepId(null); }} aria-expanded={expanded} type="button">
      {session.status === "running" ? <LoaderCircle size={17} className="spin-icon" aria-label="Running" /> : session.status === "completed" ? <Check size={17} /> : session.status === "needs_approval" ? <CircleAlert size={17} /> : <Circle size={17} />}
      <span><strong>Execution steps · {stage}</strong><small>{tasks.length ? `${completed} / ${tasks.length} completed` : "Waiting for task details"}</small></span>
      <ChevronDown size={16} className={expanded ? "studio-chevron-open" : ""} />
    </button>
    {activity && !expanded ? <p className="studio-inline-current" aria-live="polite">{activity}</p> : null}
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

export function StudioResources({ session }: { session: AgentRuntimeSession | null }) {
  const [expanded, setExpanded] = useState(false);
  return <div className="studio-resources-wrap">
    {expanded ? <div className="studio-resource-details" role="status">
      <strong>Device telemetry is not connected</strong>
      <p>This runtime does not report CPU, memory, GPU or disk readings. No estimated readings are displayed.</p>
      {session?.providerTelemetry ? <p>Provider requests: {session.providerTelemetry.realProviderRequestCount} · Errors: {session.providerTelemetry.providerFailureCount}</p> : null}
    </div> : null}
    <button className="studio-resources" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} type="button">
      <span className="studio-resource-state"><i />Device readings unavailable</span>
      <span>CPU <b>—</b></span><span>RAM <b>—</b></span><span>GPU <b>—</b></span><span>VRAM <b>—</b></span><span>Disk <b>—</b></span>
      <ChevronDown size={12} />
    </button>
  </div>;
}
