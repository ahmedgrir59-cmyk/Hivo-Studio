import { StudioGlideSelect } from "./StudioGlideSelect";
import BellToggle from "./StudioBellToggle";
import { useState } from "react";
import { Bell, Hexagon, Monitor, Moon, Sun } from "lucide-react";
import { useLocale, type StudioLanguage } from "./locale";
import { DEFAULT_PREFS, playDoneChime, savePrefs, usePrefs, type Density, type Prefs, type ThemePref } from "./prefs-store";
import { setTrackingPaused, useActivityData } from "./activity-store";

type Draft = Prefs & { language: StudioLanguage; tracking: boolean };

function Badge({ children, tone }: { children: string; tone?: "changed" }) { return <span className={`pref-badge ${tone ?? ""}`}>{children}</span>; }

/** Preferences form. Every row changes real behaviour; nothing applies until Save, and Cancel restores the saved values. */
export default function StudioPreferences() {
  const { t, language, setLanguage } = useLocale();
  const prefs = usePrefs();
  const data = useActivityData();
  const saved: Draft = { ...prefs, language, tracking: !data.paused };
  const [draft, setDraft] = useState<Draft | null>(null);
  const cur = draft ?? saved;
  const set = (patch: Partial<Draft>) => setDraft({ ...cur, ...patch });
  const dirty = draft !== null && (Object.keys(saved) as Array<keyof Draft>).some((k) => draft[k] !== saved[k]);
  const changed = (k: keyof Draft) => draft !== null && draft[k] !== saved[k];
  const save = () => {
    if (!draft) return;
    savePrefs({ themePref: draft.themePref, density: draft.density, sounds: draft.sounds });
    if (draft.language !== language) setLanguage(draft.language);
    if (draft.tracking !== saved.tracking) setTrackingPaused(!draft.tracking);
    if (draft.sounds && !saved.sounds) playDoneChime();
    setDraft(null);
  };
  const themes: Array<[ThemePref, string, typeof Sun]> = [["system", "System", Monitor], ["light", "Light", Sun], ["dark", "Dark", Moon], ["bee", "Bee dark", Hexagon]];
  const densities: Array<[Density, string]> = [["compact", "Compact"], ["cozy", "Cozy"], ["comfortable", "Comfortable"]];
  return <section className="pref-card" aria-label={t("Workspace preferences")}>
    <header><h3>{t("Workspace preferences")}</h3><p>{t("Defaults for appearance, language, activity and sounds.")}</p></header>
    <div className="pref-rows">
      <div className="pref-row">
        <div className="pref-text"><b>{t("Theme")} <Badge>{t("This device")}</Badge>{changed("themePref") ? <Badge tone="changed">{t("Changed")}</Badge> : null}</b><p>{t("Choose how this device renders the interface.")}</p></div>
        <div className="pref-radios" role="radiogroup" aria-label={t("Theme")}>
          {themes.map(([id, label, Icon]) => <button key={id} type="button" role="radio" aria-checked={cur.themePref === id} className={cur.themePref === id ? "is-on" : ""} onClick={() => set({ themePref: id })}><i /><Icon size={14} strokeWidth={1.8} />{t(label)}</button>)}
        </div>
      </div>
      <div className="pref-row">
        <div className="pref-text"><b>{t("Density")} {cur.density === DEFAULT_PREFS.density ? <Badge>{t("Recommended")}</Badge> : null}{changed("density") ? <Badge tone="changed">{t("Changed")}</Badge> : null}</b><p>{t("Set the spacing of lists and panels.")}</p></div>
        <StudioGlideSelect ariaLabel={t("Density")} value={cur.density} options={densities.map(([id, label]) => ({ value: id, label: t(label) }))} onChange={(v) => set({ density: v as Density })} />
      </div>
      <div className="pref-row">
        <div className="pref-text"><b>{t("Language")} {changed("language") ? <Badge tone="changed">{t("Changed")}</Badge> : null}</b><p>{t("Use this language across Hivo. Arabic switches the layout to right to left.")}</p></div>
        <StudioGlideSelect ariaLabel={t("Language")} value={cur.language} options={[{ value: "en", label: "English" }, { value: "ar", label: "العربية" }]} onChange={(v) => set({ language: v as StudioLanguage })} />
      </div>
      <div className="pref-row">
        <div className="pref-text"><b>{t("Track active time")} <Badge>{t("Recommended")}</Badge>{changed("tracking") ? <Badge tone="changed">{t("Changed")}</Badge> : null}</b><p>{t("Counts focused time on this computer for your activity summary. Nothing leaves your device.")}</p></div>
        <button type="button" role="switch" aria-checked={cur.tracking} aria-label={t("Track active time")} className={`pref-switch ${cur.tracking ? "is-on" : ""}`} onClick={() => set({ tracking: !cur.tracking })}><i /></button>
      </div>
      <div className="pref-row">
        <div className="pref-text"><b>{t("Play a sound when a run finishes")} {changed("sounds") ? <Badge tone="changed">{t("Changed")}</Badge> : null}</b><p>{t("A short chime when Hivo finishes working on your request.")}</p></div>
        <BellToggle
          pressed={cur.sounds}
          onChange={(v) => set({ sounds: v })}
          label={t("Play a sound when a run finishes")}
          offLabel={t("Notify me")}
          onLabel={t("You'll hear a chime")}
          icon={<Bell size={16} strokeWidth={1.8} />}
          size="sm"
          badge={false}
          color="currentColor"
          background="color-mix(in srgb, currentColor 14%, transparent)"
          onColor="#ffffff"
          onBackground="var(--studio-sage, #5f8a6a)"
        />
      </div>
    </div>
    <footer><span>{dirty ? t("Unsaved preferences") : t("All preferences saved")}</span>
      <div><button type="button" className="pref-btn" disabled={!dirty} onClick={() => setDraft(null)}>{t("Cancel")}</button><button type="button" className="pref-btn is-primary" disabled={!dirty} onClick={save}>{t("Save changes")}</button></div></footer>
  </section>;
}
