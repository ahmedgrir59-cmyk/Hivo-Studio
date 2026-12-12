import { useEffect, useRef, useState } from "react";

/**
 * Local-only activity record. Everything lives in this Windows user's localStorage.
 * It stores time per hour, per broad category and per project name. It never stores
 * prompts, code, file contents or anything typed.
 */
export type ActivityCategory = "building" | "reviewing" | "files" | "planning" | "chatting";
export const ACTIVITY_CATEGORIES: ActivityCategory[] = ["reviewing", "building", "files", "planning", "chatting"];

export type RunRecord = { id: string; at: number; project: string; model: string; durationMs?: number; status: "running" | "completed" | "failed" };
type Bucket = { t: number; c: Partial<Record<ActivityCategory, number>>; p: Record<string, number> };
export type ActivityData = { name: string; paused: boolean; hours: Record<string, Bucket>; runs: RunRecord[] };

const KEY = "hivo.activity.v1";
export const IDLE_LIMIT_MS = 4 * 60 * 1000;
const TICK_MS = 1000;
const KEEP_DAYS = 35;
const MAX_RUNS = 200;

const empty = (): ActivityData => ({ name: "", paused: false, hours: {}, runs: [] });

function load(): ActivityData {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") {
      return { name: typeof raw.name === "string" ? raw.name : "", paused: Boolean(raw.paused), hours: raw.hours && typeof raw.hours === "object" ? raw.hours : {}, runs: Array.isArray(raw.runs) ? raw.runs : [] };
    }
  } catch { /* unreadable record: start clean */ }
  return empty();
}

let data: ActivityData = load();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function emit() { listeners.forEach((fn) => fn()); }
function persistSoon() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked: keep in memory */ } }, 800);
}
function update(next: ActivityData, immediate = false) {
  data = next;
  emit();
  if (immediate) { window.clearTimeout(saveTimer); try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ } }
  else persistSoon();
}

export const hourKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}`; };
export const dayKey = (ms: number) => hourKey(ms).slice(0, 10);
const keyToMs = (key: string) => { const [d, h] = key.split("T"); const [y, m, day] = d.split("-").map(Number); return new Date(y, m - 1, day, Number(h)).getTime(); };

export function useActivityData(): ActivityData {
  const [, force] = useState(0);
  useEffect(() => { const fn = () => force((n) => n + 1); listeners.add(fn); return () => { listeners.delete(fn); }; }, []);
  return data;
}

export function setProfileName(name: string) { update({ ...data, name: name.slice(0, 40) }, true); }
export function setTrackingPaused(paused: boolean) { update({ ...data, paused }, true); }
export function clearActivity() { update({ ...data, hours: {}, runs: [] }, true); }

export function startRun(project: string, model: string): string {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  update({ ...data, runs: [{ id, at: Date.now(), project, model: model || "unknown", status: "running" as const }, ...data.runs].slice(0, MAX_RUNS) });
  return id;
}
export function finishRun(id: string, ok: boolean) {
  update({ ...data, runs: data.runs.map((r) => r.id === id ? { ...r, status: ok ? "completed" as const : "failed" as const, durationMs: Date.now() - r.at } : r) }, true);
}

/** Counts focused, visible time. Pauses after four minutes without keyboard, scroll or pointer input. */
export function useActivityTracker(category: ActivityCategory, project: string) {
  const lastInput = useRef(Date.now());
  const ctx = useRef({ category, project });
  ctx.current = { category, project };
  useEffect(() => {
    const mark = () => { lastInput.current = Date.now(); };
    const events: Array<keyof WindowEventMap> = ["keydown", "pointerdown", "pointermove", "wheel", "scroll", "touchstart"];
    events.forEach((name) => window.addEventListener(name, mark, { passive: true, capture: true }));
    const timer = window.setInterval(() => {
      if (data.paused) return;
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      if (Date.now() - lastInput.current > IDLE_LIMIT_MS) return;
      const now = Date.now();
      const key = hourKey(now);
      const bucket: Bucket = data.hours[key] ?? { t: 0, c: {}, p: {} };
      const { category: cat, project: proj } = ctx.current;
      const next: Bucket = { t: bucket.t + TICK_MS, c: { ...bucket.c, [cat]: (bucket.c[cat] ?? 0) + TICK_MS }, p: proj ? { ...bucket.p, [proj]: (bucket.p[proj] ?? 0) + TICK_MS } : bucket.p };
      const hours = { ...data.hours, [key]: next };
      const cutoff = now - KEEP_DAYS * 86400000;
      for (const k of Object.keys(hours)) if (keyToMs(k) < cutoff) delete hours[k];
      data = { ...data, hours };
      emit();
      persistSoon();
    }, TICK_MS);
    const flush = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ } };
    window.addEventListener("beforeunload", flush);
    return () => { events.forEach((name) => window.removeEventListener(name, mark, { capture: true })); window.clearInterval(timer); window.removeEventListener("beforeunload", flush); flush(); };
  }, []);
}

export type Summary = {
  todayMs: number; weekMs: number; topCategory: ActivityCategory | null; topProject: { name: string; ms: number } | null;
  categoryMs: Record<ActivityCategory, number>; projects: Array<{ name: string; ms: number }>; hasData: boolean;
};

export function summarize(d: ActivityData, now = Date.now()): Summary {
  const today = dayKey(now);
  const weekStart = now - 7 * 86400000;
  let todayMs = 0, weekMs = 0;
  const categoryMs: Record<ActivityCategory, number> = { building: 0, reviewing: 0, files: 0, planning: 0, chatting: 0 };
  const proj: Record<string, number> = {};
  for (const [k, b] of Object.entries(d.hours)) {
    if (k.startsWith(today)) todayMs += b.t;
    if (keyToMs(k) >= weekStart) {
      weekMs += b.t;
      for (const c of ACTIVITY_CATEGORIES) categoryMs[c] += b.c[c] ?? 0;
      for (const [n, ms] of Object.entries(b.p)) proj[n] = (proj[n] ?? 0) + ms;
    }
  }
  const projects = Object.entries(proj).map(([name, ms]) => ({ name, ms })).sort((a, b) => b.ms - a.ms);
  const topCat = ACTIVITY_CATEGORIES.reduce<ActivityCategory | null>((best, c) => categoryMs[c] > (best ? categoryMs[best] : 0) ? c : best, null);
  return { todayMs, weekMs, topCategory: topCat, topProject: projects[0] ?? null, categoryMs, projects, hasData: weekMs > 0 };
}

export type TrendRange = "24h" | "7d" | "30d";
/** Active minutes per slot: 24 hourly slots, 7 daily slots or 30 daily slots, oldest first. */
export function trendSeries(d: ActivityData, range: TrendRange, now = Date.now()): Array<{ label: number; minutes: number }> {
  const out: Array<{ label: number; minutes: number }> = [];
  if (range === "24h") {
    for (let i = 23; i >= 0; i -= 1) { const at = now - i * 3600000; out.push({ label: at, minutes: (d.hours[hourKey(at)]?.t ?? 0) / 60000 }); }
    return out;
  }
  const days = range === "7d" ? 7 : 30;
  for (let i = days - 1; i >= 0; i -= 1) {
    const at = now - i * 86400000; const dk = dayKey(at);
    let ms = 0; for (const [k, b] of Object.entries(d.hours)) if (k.startsWith(dk)) ms += b.t;
    out.push({ label: at, minutes: ms / 60000 });
  }
  return out;
}

export function formatDuration(ms: number, t: (s: string) => string): string {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return ms >= 1000 ? `${Math.round(ms / 1000)} ${t("sec")}` : `0 ${t("min")}`;
  if (mins < 60) return `${mins} ${t("min")}`;
  return `${Math.floor(mins / 60)} ${t("hr")} ${mins % 60} ${t("min")}`;
}


/** Names and sizes of files the user attached to a chat run. Contents are never kept. */
export type SentFile = { id: string; name: string; size: number; at: number; project: string; sessionId: string };
const SENT_KEY = "hivo.sentFiles.v1";
let sent: SentFile[] = (() => { try { const raw = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]"); return Array.isArray(raw) ? raw : []; } catch { return []; } })();
export function recordSentFiles(files: Array<{ name: string; size: number }>, project: string, sessionId: string) {
  if (!files.length) return;
  const at = Date.now();
  sent = [...files.map((f, i) => ({ id: `${at}-${i}-${Math.random().toString(36).slice(2, 6)}`, name: f.name, size: f.size, at, project, sessionId })), ...sent].slice(0, 500);
  try { localStorage.setItem(SENT_KEY, JSON.stringify(sent)); } catch { /* ignore */ }
  emit();
}
export function clearSentFiles() { sent = []; try { localStorage.removeItem(SENT_KEY); } catch { /* ignore */ } emit(); }
export function useSentFiles(): SentFile[] {
  const [, force] = useState(0);
  useEffect(() => { const fn = () => force((n) => n + 1); listeners.add(fn); return () => { listeners.delete(fn); }; }, []);
  return sent;
}
