import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useLocale } from "./locale";
import { clampZoom, stepZoom, parseZoom } from "./zoom-model";

const KEY = "hivo.studio.global-zoom.v3";
const LEGACY_KEY = "hivo.studio.chat-zoom.v2";
export function useUiZoom() {
  const [requested, setRequested] = useState(() => {
    try { return parseZoom(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY)); } catch { return 1; }
  });
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState(false);
  const applied = useRef(1);
  const step = useCallback((dir: 1 | -1) => setRequested(value => stepZoom(value, dir)), []);
  const reset = useCallback(() => setRequested(1), []);
  // CSS page zoom is supported by Chromium/WebView2 and reflows layout. No native IPC
  // permission or runtime bridge is needed, so a rejected setZoom cannot silently undo input.
  useEffect(() => {
    const root = document.documentElement;
    const next = clampZoom(requested);
    const refresh = () => {
      const width = window.innerWidth / next;
      root.toggleAttribute("data-hivo-zoom-compact", width < 1050);
      root.toggleAttribute("data-hivo-zoom-tiny", width < 760);
    };
    try {
      if (!CSS.supports("zoom", "1.1")) throw new Error("Page zoom is unsupported");
      root.style.zoom = String(next);
      root.setAttribute("data-hivo-page-zoom", "");
      root.style.setProperty("--hivo-page-zoom", String(next));
      refresh(); applied.current = next; setZoom(next); setError(false);
      try { localStorage.setItem(KEY, String(next)); } catch { /* memory only */ }
    } catch (err) {
      setError(true); setZoom(applied.current); console.warn("Hivo page zoom failed", err);
    }
    window.addEventListener("resize", refresh);
    return () => window.removeEventListener("resize", refresh);
  }, [requested]);
  useEffect(() => () => {
    const root = document.documentElement;
    root.style.removeProperty("zoom"); root.style.removeProperty("--hivo-page-zoom");
    for(const attr of ["data-hivo-page-zoom","data-hivo-zoom-compact","data-hivo-zoom-tiny"])root.removeAttribute(attr);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
      const key = event.key;
      if (key === "+" || key === "=" || event.code === "NumpadAdd") { event.preventDefault(); event.stopPropagation(); step(1); }
      else if (key === "-" || key === "_" || event.code === "NumpadSubtract") { event.preventDefault(); event.stopPropagation(); step(-1); }
      else if (key === "0" || event.code === "Numpad0") { event.preventDefault(); event.stopPropagation(); reset(); }
    };
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || !Number.isFinite(event.deltaY) || event.deltaY === 0) return;
      if(event.cancelable) event.preventDefault();
      event.stopPropagation();
      // Precision touchpads generate small fractional ctrl-wheel events. Apply
      // each delta instead of discarding gestures below a notch threshold.
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      if (Math.abs(delta) >= 80) step(delta < 0 ? 1 : -1);
      else setRequested(value => clampZoom(value * Math.exp(-delta * .006)));
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("wheel", onWheel, true); };
  }, [step, reset]);
  return { zoom, step, reset, error };
}

export function ZoomControl({ zoom, step, reset, error = false }: { zoom: number; step: (dir: 1 | -1) => void; reset: () => void; error?: boolean }) {
  const { t } = useLocale();
  return <div className="studio-zoom" role="group" aria-label={t("Zoom")}>
    <button type="button" onClick={() => step(-1)} disabled={zoom <= .5} title={t("Zoom out (Ctrl -)")} aria-label={t("Zoom out (Ctrl -)")}><Minus size={14} /></button>
    <button type="button" className="studio-zoom-value" onClick={reset} title={error ? t("Page zoom failed; try again.") : t("Reset zoom (Ctrl 0)")} aria-label={t("Reset zoom (Ctrl 0)")}>{Math.round(zoom * 100)}%{error ? " !" : ""}</button>
    <button type="button" onClick={() => step(1)} disabled={zoom >= 2} title={t("Zoom in (Ctrl +)")} aria-label={t("Zoom in (Ctrl +)")}><Plus size={14} /></button>
  </div>;
}
