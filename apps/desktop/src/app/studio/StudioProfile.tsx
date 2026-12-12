import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Pause, Play, ShieldCheck, Trash2 } from "lucide-react";
import { StudioDialog } from "./StudioDialog";
import { useLocale } from "./locale";
import { ACTIVITY_CATEGORIES, clearActivity, formatDuration, setProfileName, setTrackingPaused, summarize, useActivityData, type ActivityCategory, type Summary } from "./activity-store";

export const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  reviewing: "Reviewing changes", building: "Building", files: "Working with files", planning: "Planning", chatting: "Chatting & planning"
};
const MIN = 60000;
/** Clearly labelled layout sample, only shown while nothing real has been tracked yet. */
export const SAMPLE_SUMMARY: Summary = {
  todayMs: 36 * MIN, weekMs: 252 * MIN, topCategory: "reviewing", hasData: false,
  categoryMs: { reviewing: 108 * MIN, building: 73 * MIN, files: 0, planning: 0, chatting: 71 * MIN },
  projects: [{ name: "Hivo Studio UI", ms: 82 * MIN }, { name: "Notes app", ms: 47 * MIN }, { name: "Landing page", ms: 31 * MIN }],
  topProject: { name: "Hivo Studio UI", ms: 82 * MIN }
};

const initials = (name: string) => (name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "H");

export function useDisplaySummary() {
  const data = useActivityData();
  const real = summarize(data);
  return { data, summary: real.hasData ? real : SAMPLE_SUMMARY, isSample: !real.hasData };
}

export default function StudioProfile({ onClose, onBack, backLabel }: { onClose: () => void; onBack?: () => void; backLabel?: string }) {
  const { t, language } = useLocale();
  const { data, summary, isSample } = useDisplaySummary();
  const [tab, setTab] = useState<"overview" | "activity" | "privacy">("overview");
  const [name, setName] = useState(data.name);
  const [confirmClear, setConfirmClear] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
  const shownName = name.trim() || t("Hivo user");
  const total = Object.values(summary.categoryMs).reduce((a, b) => a + b, 0);
  const tabs: Array<["overview" | "activity" | "privacy", string]> = [["overview", "Overview"], ["activity", "Activity"], ["privacy", "Privacy"]];
  const fmt = (ms: number) => formatDuration(ms, t);
  return <StudioDialog title={t("Profile & activity")} onClose={onClose} onBack={onBack} backLabel={backLabel}>
    <div className="studio-profile">
      <div className="studio-profile-top">
        <span className="studio-profile-kicker">{t("Your space, your rhythm")}</span>
        <span className={`studio-sample-pill ${isSample ? "" : "is-live"}`}>{isSample ? t("Preview sample data") : t("Live · from this device")}</span>
      </div>
      <div className="studio-profile-tabs" role="tablist">
        {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-active" : ""} onClick={() => setTab(id)}>{t(label)}</button>)}
      </div>
      {tab === "overview" ? <div className="studio-profile-pane">
        <div className="studio-profile-row">
          <div className="studio-glass-card">
            <div className="studio-glass-head"><span><b>H</b>{t("Hivo · Local profile")}</span><em>{t("On device")}</em></div>
            <div className="studio-glass-body">
              <span className="studio-glass-badge">{initials(shownName)}</span>
              <div><small>{t("Your workspace profile")}</small><strong>{shownName}</strong><p>{t("Personal activity summary")}</p></div>
            </div>
            <div className="studio-glass-foot">{t("Private to this Windows user")}</div>
          </div>
          <div className="studio-name-card">
            <label htmlFor="studio-display-name">{t("Display name")}</label>
            <input id="studio-display-name" value={name} maxLength={40} placeholder={t("Hivo user")} onChange={(e) => { setName(e.target.value); window.clearTimeout(saveTimer.current); const v = e.target.value; saveTimer.current = window.setTimeout(() => setProfileName(v.trim()), 300); }} onBlur={() => { window.clearTimeout(saveTimer.current); setProfileName(name.trim()); }} />
            <p>{t("Saved on this computer only.")}</p>
          </div>
        </div>
        <div className="studio-profile-section"><span className="studio-profile-kicker">{t("Local activity")}</span>
          <div className="studio-profile-sectionhead"><h3>{t("Time well spent")}</h3><span className={`studio-tracking-pill ${data.paused ? "is-paused" : ""}`}><i />{data.paused ? t("Tracking paused") : t("Tracking on")}</span></div>
        </div>
        <div className="studio-stat-grid">
          <div><small>{t("Today · active time")}</small><strong>{fmt(summary.todayMs)}</strong><span>{isSample ? t("Sample value for layout preview") : t("Focused time on this computer")}</span></div>
          <div><small>{t("Last 7 days")}</small><strong>{fmt(summary.weekMs)}</strong><span>{isSample ? t("Sample value for layout preview") : t("Focused time on this computer")}</span></div>
          <div><small>{t("Most active in")}</small><strong>{summary.topCategory ? t(CATEGORY_LABEL[summary.topCategory]) : "—"}</strong><span>{summary.topCategory ? `${fmt(summary.categoryMs[summary.topCategory])}${isSample ? ` · ${t("sample")}` : ""}` : t("Nothing tracked yet")}</span></div>
          <div><small>{t("Top project")}</small><strong>{summary.topProject?.name ?? "—"}</strong><span>{summary.topProject ? `${fmt(summary.topProject.ms)}${isSample ? ` · ${t("sample")}` : ""}` : t("Nothing tracked yet")}</span></div>
        </div>
      </div> : null}
      {tab === "activity" ? <div className="studio-profile-pane">
        <div className="studio-week-card">
          <h3>{t("Your week")}</h3>
          {ACTIVITY_CATEGORIES.filter((c) => summary.categoryMs[c] > 0).map((c) => {
            const pct = total ? Math.round((summary.categoryMs[c] / total) * 100) : 0;
            return <div className="studio-week-row" key={c}><div><span>{t(CATEGORY_LABEL[c])}</span><b>{fmt(summary.categoryMs[c])} · {pct}%</b></div><div className="studio-bar"><i style={{ width: `${pct}%` }} /></div></div>;
          })}
          {total === 0 ? <p className="studio-profile-empty">{t("Nothing tracked yet")}</p> : null}
        </div>
        <div className="studio-week-card">
          <h3>{t("Top projects")}</h3>
          {summary.projects.slice(0, 5).map((p) => <div className="studio-project-row" key={p.name}><span>{p.name}</span><b>{fmt(p.ms)}</b></div>)}
          {summary.projects.length === 0 ? <p className="studio-profile-empty">{t("Nothing tracked yet")}</p> : null}
        </div>
        {isSample ? <p className="studio-profile-note">{t("These are sample values. Real numbers replace them after you use Hivo for a minute.")}</p> : null}
      </div> : null}
      {tab === "privacy" ? <div className="studio-profile-pane">
        <div className="studio-privacy-note"><ShieldCheck size={16} strokeWidth={1.8} /><span>{t("Hivo records active app time and broad activity types only. It does not store prompts, source code, or file contents. The summary stays in this Windows user's local storage.")}</span></div>
        <div className="studio-privacy-card">
          <div><b>{t("Active time")}</b><p>{t("Counted while Hivo is visible and focused, then paused after four minutes without keyboard, scroll, or pointer input.")}</p></div>
          <div><b>{t("Activity categories")}</b><p>{t("Based on visible Hivo actions such as building, reviewing changes, working with files, planning, or chatting. Not inferred thoughts.")}</p></div>
          <div><b>{t("Camera")}</b><p>{t("Not used. The reflective card uses a lightweight visual effect without camera access.")}</p></div>
        </div>
        <div className="studio-privacy-actions">
          <button type="button" className="studio-pill-button" onClick={() => setTrackingPaused(!data.paused)}>{data.paused ? <Play size={16} strokeWidth={1.8} /> : <Pause size={16} strokeWidth={1.8} />}{data.paused ? t("Resume tracking") : t("Pause tracking")}</button>
          {confirmClear
            ? <span className="studio-confirm"><button type="button" className="studio-pill-button is-danger" onClick={() => { clearActivity(); setConfirmClear(false); }}><Trash2 size={16} strokeWidth={1.8} />{t("Yes, clear")}</button><button type="button" className="studio-pill-button" onClick={() => setConfirmClear(false)}>{t("Cancel")}</button></span>
            : <button type="button" className="studio-pill-button is-danger" onClick={() => setConfirmClear(true)}>{isSample ? <EyeOff size={16} strokeWidth={1.8} /> : <Eye size={16} strokeWidth={1.8} />}{t("Clear activity data")}</button>}
        </div>
      </div> : null}
      <span hidden>{language}</span>
    </div>
  </StudioDialog>;
}
