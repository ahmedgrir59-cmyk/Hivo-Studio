import { useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { useMagicBento } from "./useMagicBento";
import { Activity, BarChart3, Clock, Cpu, Timer, Zap } from "lucide-react";
import { useLocale } from "./locale";
import StudioUsageChart, { type GpuInfo, type UsageSample } from "./StudioUsageChart";
import { dayKey, formatDuration, trendSeries, useActivityData, type RunRecord, type TrendRange } from "./activity-store";
import { useDisplaySummary } from "./StudioProfile";


const SAMPLE_RUNS: RunRecord[] = [
  { id: "s1", at: 0, project: "Hivo Studio UI", model: "qwen2.5-coder", durationMs: 95000, status: "completed" },
  { id: "s2", at: 0, project: "Hivo Studio UI", model: "llama3.2", durationMs: 41000, status: "completed" },
  { id: "s3", at: 0, project: "Notes app", model: "qwen2.5-coder", durationMs: 128000, status: "completed" },
  { id: "s4", at: 0, project: "Notes app", model: "mistral-nemo", durationMs: 77000, status: "failed" },
  { id: "s5", at: 0, project: "Landing page", model: "llama3.2", durationMs: 52000, status: "completed" }
];
const SAMPLE_TREND = [20, 34, 27, 41, 52, 45, 36];

function TrendChart({ values, labels, unit }: { values: number[]; labels: string[]; unit: string }) {
  const { language } = useLocale();
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 240, P = { t: 28, r: 16, b: 28, l: 16 };
  const rtl = language === "ar";
  const max = Math.max(1, ...values) * 1.15;
  const n = values.length;
  const x = (i: number) => { const r = n <= 1 ? 0.5 : i / (n - 1); return P.l + (rtl ? 1 - r : r) * (W - P.l - P.r); };
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / max);
  const pts = values.map((v, i) => [x(i), y(v)] as [number, number]);
  let line = pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  for (let i = 1; i < pts.length; i += 1) { const mx = (pts[i - 1][0] + pts[i][0]) / 2; line += ` C${mx},${pts[i - 1][1]} ${mx},${pts[i][1]} ${pts[i][0]},${pts[i][1]}`; }
  const area = pts.length ? `${line} L${pts[pts.length - 1][0]},${y(0)} L${pts[0][0]},${y(0)} Z` : "";
  const peak = values.indexOf(Math.max(...values));
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    let ratio = (e.clientX - r.left) / r.width; if (rtl) ratio = 1 - ratio;
    setHover(Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1)))));
  };
  const tip = hover ?? peak;
  return <div className="studio-trend">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={unit} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <defs><linearGradient id={`tg${gid}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--studio-amber)" stopOpacity=".32" /><stop offset="1" stopColor="var(--studio-amber)" stopOpacity="0" /></linearGradient></defs>
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={P.l} x2={W - P.r} y1={P.t + (H - P.t - P.b) * f} y2={P.t + (H - P.t - P.b) * f} className="studio-trend-grid" />)}
      <path d={area} fill={`url(#tg${gid})`} /><path d={line} className="studio-trend-line" />
      {n ? <><line x1={pts[tip][0]} x2={pts[tip][0]} y1={P.t} y2={y(0)} className="studio-trend-cursor" /><circle cx={pts[tip][0]} cy={pts[tip][1]} r="4.5" className="studio-trend-dot" /></> : null}
    </svg>
    {n ? <div className={`studio-trend-tip ${hover === null ? "is-peak" : ""}`} style={{ insetInlineStart: `${(pts[tip][0] / W) * 100}%`, top: `${(pts[tip][1] / H) * 100}%` }}><b>{Math.round(values[tip])} {unit}</b><small>{labels[tip]}</small></div> : null}
    <div className="studio-trend-axis">{labels.filter((_, i) => n <= 8 || i % Math.ceil(n / 7) === 0).map((l, i) => <span key={i}>{l}</span>)}</div>
  </div>;
}

export function OverviewSubnav({ onJump }: { onJump: (id: string) => void }) {
  const { t } = useLocale();
  const items: Array<[string, string, typeof Activity]> = [["usage", "Usage & KPIs", BarChart3], ["models", "Model usage", Cpu], ["runs", "Recent runs", Clock]];
  return <div className="studio-overview-subnav">
    <strong>{t("Overview")}</strong>
    {items.map(([id, label, Icon]) => <button key={id} type="button" onClick={() => onJump(id)}><Icon size={16} strokeWidth={1.8} />{t(label)}</button>)}
    <small>{t("Opens the Overview screen in the main area.")}</small>
  </div>;
}

function MbFx() {
  return <><span className="studio-mb-light" aria-hidden="true" /><canvas className="studio-mb-stars" aria-hidden="true" /><span className="studio-mb-border" aria-hidden="true" /></>;
}

export default function StudioOverview({ onBack, usageSamples, gpu }: { onBack: () => void; usageSamples: UsageSample[]; gpu?: GpuInfo }) {
  const bentoRef = useRef<HTMLDivElement>(null);
  useMagicBento(bentoRef, ".studio-kpi, .studio-card", { spotlightRadius: 300, enableStars: true, particleCount: 20, enableTilt: true, enableMagnetism: true, clickEffect: true, intro: true, glow: [241, 178, 65] });
  const { t, language } = useLocale();
  const data = useActivityData();
  const { summary, isSample } = useDisplaySummary();
  const [range, setRange] = useState<TrendRange>("7d");
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const hasRuns = data.runs.length > 0;
  const sampleAll = isSample && !hasRuns;
  const runs = sampleAll ? SAMPLE_RUNS : data.runs;
  const now = Date.now();
  const today = dayKey(now);
  const weekRuns = sampleAll ? SAMPLE_RUNS : data.runs.filter((r) => r.at >= now - 7 * 86400000);
  const todayRuns = sampleAll ? SAMPLE_RUNS.length : data.runs.filter((r) => dayKey(r.at) === today).length;
  const timed = weekRuns.filter((r) => r.durationMs);
  const computeMs = timed.reduce((a, r) => a + (r.durationMs ?? 0), 0);
  const avgMs = timed.length ? computeMs / timed.length : 0;
  const series = useMemo(() => sampleAll || isSample ? null : trendSeries(data, range, now), [data, range, sampleAll, isSample]);
  const sampleValues = range === "24h" ? Array.from({ length: 24 }, (_, i) => 10 + 8 * Math.sin(i / 3) + (i % 5) * 3) : range === "30d" ? Array.from({ length: 30 }, (_, i) => 25 + 15 * Math.sin(i / 4) + (i % 6) * 2) : SAMPLE_TREND;
  const values = series ? series.map((s) => s.minutes) : sampleValues;
  const labels = series ? series.map((s) => range === "24h" ? new Date(s.label).toLocaleTimeString(locale, { hour: "numeric" }) : new Date(s.label).toLocaleDateString(locale, { weekday: range === "7d" ? "short" : undefined, day: range === "30d" ? "numeric" : undefined }))
    : values.map((_, i) => range === "7d" ? new Date(now - (6 - i) * 86400000).toLocaleDateString(locale, { weekday: "short" }) : String(i + 1));
  const modelCounts: Record<string, { n: number; ms: number; timed: number }> = {};
  for (const r of weekRuns) { const m = modelCounts[r.model] ?? { n: 0, ms: 0, timed: 0 }; m.n += 1; if (r.durationMs) { m.ms += r.durationMs; m.timed += 1; } modelCounts[r.model] = m; }
  const models = Object.entries(modelCounts).sort((a, b) => b[1].n - a[1].n);
  const fmt = (ms: number) => formatDuration(ms, t);
  const statusLabel = (s: RunRecord["status"]) => s === "completed" ? t("Completed") : s === "failed" ? t("Failed") : t("Running");
  const kpis: Array<[string, string, string, typeof Zap]> = [
    ["Runs today", String(todayRuns), "Agent runs started from this app", Zap],
    ["Active time today", fmt(summary.todayMs), "Focused time on this computer", Activity],
    ["Avg run time", avgMs ? fmt(avgMs) : "—", "Measured per finished run", Timer],
    ["Local compute time", computeMs ? fmt(computeMs) : "—", "Run time this week, on your machine", Cpu]
  ];
  const palette = ["var(--studio-amber)", "var(--studio-sage, #3f8a6b)", "#b5483a", "#6b7a99"];
  return <section className="studio-overview-screen" aria-label={t("Overview")}>
    <div className="studio-overview-inner studio-mb" ref={bentoRef} data-intro="" data-motion="">
      <button type="button" className="studio-back-pill" onClick={onBack}>← {t("Back")}</button>
      <header className="studio-overview-head"><div><h1>{t("Overview")}</h1><p>{t("How your workspace is doing at a glance")}</p></div>
        <span className={`studio-sample-pill ${sampleAll ? "" : "is-live"}`}>{sampleAll ? t("Preview sample data") : isSample ? t("Partly sample data") : t("Live · from this device")}</span></header>
      <div className="studio-kpis" id="studio-ov-usage">
        {kpis.map(([label, value, note, Icon]) => <div key={label} className="studio-kpi" data-mb-tilt=""><MbFx /><small><Icon size={13} strokeWidth={1.8} />{t(label)}</small><strong>{value}</strong><span>{sampleAll ? t("Sample value for layout preview") : t(note)}</span></div>)}
      </div>
      <div className="studio-card"><MbFx />
        <div className="studio-card-head"><div><h3>{t("Usage trend")}</h3><small>{t("Active minutes per period")}{isSample ? ` · ${t("sample")}` : ""}</small></div>
          <div className="studio-seg" role="group">{(["24h", "7d", "30d"] as TrendRange[]).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>)}</div></div>
        <TrendChart values={values} labels={labels} unit={t("min")} />
      </div>
      <div className="studio-card"><MbFx /><div className="studio-card-head"><div><h3>{t("Live CPU and RAM usage")}</h3><small>{t("CPU and RAM are read from this computer every few seconds.")}</small></div></div><StudioUsageChart samples={usageSamples} gpu={gpu} /></div>
      <div className="studio-overview-cols">
        <div className="studio-card" id="studio-ov-models"><MbFx /><div className="studio-card-head"><div><h3>{t("Model usage")}</h3><small>{t("Share of runs this week")}{sampleAll ? ` · ${t("sample")}` : ""}</small></div></div>
          {models.length === 0 ? <p className="studio-profile-empty">{t("No runs yet.")}</p> : models.map(([name, m], i) => {
            const pct = Math.round((m.n / weekRuns.length) * 100);
            return <div className="studio-model-row" key={name}><div><b>{name}</b><span>{pct}%</span></div><div className="studio-bar"><i style={{ width: `${pct}%`, background: palette[i % palette.length] }} /></div><small>{m.n} {t("runs")}{m.timed ? ` · ${fmt(m.ms / m.timed)} ${t("avg")}` : ""}</small></div>;
          })}
        </div>
        <div className="studio-card" id="studio-ov-runs"><MbFx /><div className="studio-card-head"><div><h3>{t("Recent runs")}</h3><small>{t("Latest runs across projects")}{sampleAll ? ` · ${t("sample")}` : ""}</small></div><span className="studio-count-pill">{Math.min(5, runs.length)} {t("runs")}</span></div>
          {runs.length === 0 ? <p className="studio-profile-empty">{t("No runs yet.")}</p> : runs.slice(0, 5).map((r) => <div className="studio-run-row" key={r.id}><div><b>{r.project || "—"}</b><small>{r.model}{r.durationMs ? ` · ${fmt(r.durationMs)}` : ""}{r.at ? ` · ${new Date(r.at).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}` : ""}</small></div><em className={`is-${r.status}`}>{statusLabel(r.status)}</em></div>)}
        </div>
      </div>
    </div>
  </section>;
}

