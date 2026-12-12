import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark" | "bee";
export type Density = "compact" | "cozy" | "comfortable";
export type Prefs = { themePref: ThemePref; density: Density; sounds: boolean };

const KEY = "hivo.studio.prefs.v1";
export const DEFAULT_PREFS: Prefs = { themePref: "light", density: "cozy", sounds: false };

function load(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") {
      return {
        themePref: raw.themePref === "system" || raw.themePref === "dark" || raw.themePref === "bee" || raw.themePref === "light" ? raw.themePref : DEFAULT_PREFS.themePref,
        density: raw.density === "compact" || raw.density === "comfortable" ? raw.density : "cozy",
        sounds: raw.sounds === true
      };
    }
    // First run after this feature: keep whatever theme the app already stored.
    const legacy = localStorage.getItem("hivo.studio.theme");
    if (legacy === "dark") return { ...DEFAULT_PREFS, themePref: "dark" };
  } catch { /* unreadable: defaults */ }
  return { ...DEFAULT_PREFS };
}

let prefs: Prefs = load();
const listeners = new Set<() => void>();

export function getPrefs(): Prefs { return prefs; }
export function savePrefs(next: Prefs) {
  prefs = next;
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* applied for this session only */ }
  applyDensity(prefs.density);
  listeners.forEach((fn) => fn());
}
export function applyDensity(density: Density) { document.documentElement.dataset.density = density; }
export function usePrefs(): Prefs {
  const [, force] = useState(0);
  useEffect(() => { const fn = () => force((n) => n + 1); listeners.add(fn); return () => { listeners.delete(fn); }; }, []);
  return prefs;
}

/** Short two-note chime made with Web Audio. No audio file, nothing downloaded. */
export function playDoneChime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      const t0 = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t0); gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      osc.connect(gain).connect(ctx.destination); osc.start(t0); osc.stop(t0 + 0.3);
    });
    window.setTimeout(() => { void ctx.close(); }, 900);
  } catch { /* sound unavailable: stay silent */ }
}
