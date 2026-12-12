import { useMemo, useRef, useState, type PointerEvent } from "react";
import { useLocale } from "./locale";

/** One reading per poll. gpu and fps are null when that sensor has no reading: nothing is estimated. */
export type UsageSample = { at: number; cpu: number; ram: number; gpu?: number | null; disk?: number | null; fps?: number | null };
export type GpuInfo = { available: boolean; name?: string | null; usage?: number | null; vramUsed?: number | null; vramTotal?: number | null } | null;

const W = 720;
const H = 240;
const PAD = { top: 16, right: 14, bottom: 26, left: 34 };
export const USAGE_THRESHOLD = 85;
type Key = "cpu" | "ram" | "gpu";
const clamp = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));

function smooth(points: Array<[number, number]>): string {
  if (!points.length) return "";
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i += 1) {
    const mx = (points[i - 1][0] + points[i][0]) / 2;
    d += ` C${mx},${points[i - 1][1]} ${mx},${points[i][1]} ${points[i][0]},${points[i][1]}`;
  }
  return d;
}
const gb = (bytes: number) => `${(bytes / 1073741824).toFixed(1)}`;

/**
 * Line chart in the Analytics 4 style: latest value, legend, thin smooth lines, a dashed
 * threshold with red points where a reading crosses it, and a footer of per-metric stats.
 */
export default function StudioUsageChart({ samples, gpu = null }: { samples: UsageSample[]; gpu?: GpuInfo }) {
  const { t, language } = useLocale();
  const rtl = language === "ar";
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Record<Key, boolean>>({ cpu: false, ram: false, gpu: false });
  const hasGpu = samples.some((s) => typeof s.gpu === "number");
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const xAt = (i: number) => { const r = samples.length <= 1 ? 1 : i / (samples.length - 1); return PAD.left + (rtl ? 1 - r : r) * innerW; };
  const yAt = (v: number) => PAD.top + innerH - (clamp(v) / 100) * innerH;
  const value = (s: UsageSample, k: Key): number | null => k === "gpu" ? (typeof s.gpu === "number" ? s.gpu : null) : s[k];
  const keys: Key[] = hasGpu ? ["cpu", "ram", "gpu"] : ["cpu", "ram"];
  const paths = useMemo(() => {
    const out: Record<Key, string> = { cpu: "", ram: "", gpu: "" };
    for (const k of ["cpu", "ram", "gpu"] as Key[]) {
      const pts: Array<[number, number]> = [];
      samples.forEach((s, i) => { const v = value(s, k); if (v !== null) pts.push([xAt(i), yAt(v)]); });
      out[k] = smooth(pts);
    }
    return out;
  }, [samples, rtl]);
  const last = samples.at(-1);
  const latest: Array<[Key, number]> = last ? keys.map((k) => [k, value(last, k)] as [Key, number | null]).filter((x): x is [Key, number] => x[1] !== null) : [];
  const top = latest.reduce<[Key, number] | null>((b, x) => (!b || x[1] > b[1] ? x : b), null);
  const label: Record<Key, string> = { cpu: t("CPU"), ram: t("RAM"), gpu: t("GPU") };
  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!samples.length) return;
    const rect = svgRef.current?.getBoundingClientRect(); if (!rect) return;
    let ratio = ((event.clientX - rect.left) / rect.width * W - PAD.left) / innerW; if (rtl) ratio = 1 - ratio;
    setHover(Math.max(0, Math.min(samples.length - 1, Math.round(ratio * (samples.length - 1)))));
  };
  const shown = hover === null ? null : samples[hover];
  const fmtTime = (at: number) => new Date(at).toLocaleTimeString(rtl ? "ar-EG" : "en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const lastFps = [...samples].reverse().find((s) => typeof s.fps === "number")?.fps ?? null;
  const diskNow = last && typeof last.disk === "number" ? last.disk : null;
  const stats: Array<{ id: string; cls: string; name: string; value: string; unit: string }> = [
    { id: "cpu", cls: "cpu", name: t("CPU load"), value: last ? String(Math.round(last.cpu)) : "—", unit: last ? "%" : "" },
    { id: "ram", cls: "ram", name: t("RAM used"), value: last ? String(Math.round(last.ram)) : "—", unit: last ? "%" : "" },
    { id: "gpu", cls: "gpu", name: t("GPU load"), value: last && typeof last.gpu === "number" ? String(Math.round(last.gpu)) : t("Unavailable"), unit: last && typeof last.gpu === "number" ? "%" : "" },
    { id: "vram", cls: "gpu", name: t("GPU memory"), value: gpu?.vramUsed != null ? `${gb(gpu.vramUsed)}${gpu.vramTotal ? ` / ${gb(gpu.vramTotal)}` : ""}` : t("Unavailable"), unit: gpu?.vramUsed != null ? "GB" : "" },
    { id: "disk", cls: "ram", name: t("Disk used"), value: diskNow !== null ? String(Math.round(diskNow)) : t("Unavailable"), unit: diskNow !== null ? "%" : "" },
    { id: "fps", cls: "cpu", name: t("Interface frame rate"), value: lastFps !== null ? String(Math.round(lastFps)) : t("Unavailable"), unit: lastFps !== null ? "fps" : "" }
  ];
  return <div className="usage-card" role="group" aria-label={t("Live CPU, RAM and GPU usage")}>
    <div className="usage-top">
      <div>
        <div className="usage-kicker">{t("Busiest now")} <span>{top ? label[top[0]] : t("Waiting for live readings…")}</span></div>
        <div className="usage-big">{top ? Math.round(top[1]) : "—"}<small>{top ? "%" : ""}</small>
          {top ? <em>↗ {Math.abs(Math.round(top[1] - USAGE_THRESHOLD))}% {top[1] >= USAGE_THRESHOLD ? t("above the line") : t("below the line")}</em> : null}</div>
      </div>
      <div className="usage-legend" role="group" aria-label={t("Series")}>
        {keys.map((k) => <button key={k} type="button" aria-pressed={!hidden[k]} onClick={() => setHidden((h) => ({ ...h, [k]: !h[k] }))}><i className={`usage-swatch usage-swatch--${k}`} />{label[k]}</button>)}
      </div>
    </div>
    <div className="usage-plot">
      {samples.length === 0 ? <div className="usage-empty">{t("Waiting for live readings…")}</div> : <>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={t("Live CPU and RAM usage")}>
          {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={PAD.left} x2={W - PAD.right} y1={yAt(v)} y2={yAt(v)} className="usage-grid" /><text x={rtl ? W - 4 : 4} y={yAt(v) + 3} textAnchor={rtl ? "end" : "start"} className="usage-tick">{v}</text></g>)}
          <line x1={PAD.left} x2={W - PAD.right} y1={yAt(USAGE_THRESHOLD)} y2={yAt(USAGE_THRESHOLD)} className="usage-threshold" />
          <text x={W / 2} y={yAt(USAGE_THRESHOLD) - 5} textAnchor="middle" className="usage-threshold-label">{t("Alert line")} {USAGE_THRESHOLD}%</text>
          {keys.map((k) => hidden[k] ? null : <path key={k} d={paths[k]} className={`usage-line usage-line--${k}`} />)}
          {keys.map((k) => hidden[k] ? null : samples.map((s, i) => { const v = value(s, k); return v !== null && v >= USAGE_THRESHOLD ? <rect key={`${k}${i}`} x={xAt(i) - 2.5} y={yAt(v) - 2.5} width="5" height="5" rx="1" className="usage-hit" /> : null; }))}
          {hover !== null ? <line x1={xAt(hover)} x2={xAt(hover)} y1={PAD.top} y2={H - PAD.bottom} className="usage-cursor" /> : null}
          {samples.length > 1 ? <><text x={xAt(0)} y={H - 6} textAnchor={rtl ? "end" : "start"} className="usage-tick">{fmtTime(samples[0].at)}</text><text x={xAt(samples.length - 1)} y={H - 6} textAnchor={rtl ? "start" : "end"} className="usage-tick">{fmtTime(samples[samples.length - 1].at)}</text></> : null}
        </svg>
        {shown ? <div className="usage-tip" style={{ insetInlineStart: `${(xAt(hover!) / W) * 100}%` }}><b>{fmtTime(shown.at)}</b>{keys.map((k) => { const v = value(shown, k); return v === null ? null : <span key={k}><i className={`usage-swatch usage-swatch--${k}`} />{label[k]} {Math.round(v)}%</span>; })}</div> : null}
      </>}
    </div>
    <div className="usage-foot">
      {stats.map((s) => <div key={s.id}><div className="usage-foot-name"><i className={`usage-swatch usage-swatch--${s.cls}`} />{s.name}</div><div className="usage-foot-value">{s.value}<small>{s.unit}</small></div></div>)}
    </div>
  </div>;
}
