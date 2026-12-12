import { useEffect, type RefObject } from "react";

/**
 * Hand-port of the React Bits MagicBento light effects for Hivo cards:
 * - border glow that lights card edges near the cursor, across neighbouring cards,
 * - a soft spotlight following the cursor inside the hovered card,
 * - a click ring of light that travels across the grid.
 * It only sets CSS variables on elements matching `selector`; colours live in CSS.
 */
export function useBentoGlow(rootRef: RefObject<HTMLElement | null>, selector: string, radius = 300) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let wave: { x: number; y: number; t0: number } | null = null;
    const cards = () => Array.from(root.querySelectorAll<HTMLElement>(selector));
    const reach = radius * 0.75;

    const clear = () => cards().forEach((c) => { c.style.setProperty("--bg-near", "0"); c.style.setProperty("--bg-hot", "0"); });
    const onMove = (event: PointerEvent) => {
      if (reduced) return;
      for (const card of cards()) {
        const r = card.getBoundingClientRect();
        const x = event.clientX - r.left, y = event.clientY - r.top;
        const dx = Math.max(r.left - event.clientX, 0, event.clientX - r.right);
        const dy = Math.max(r.top - event.clientY, 0, event.clientY - r.bottom);
        const dist = Math.hypot(dx, dy);
        const near = Math.max(0, 1 - dist / reach);
        const inside = dist === 0;
        card.style.setProperty("--bg-x", `${x}px`);
        card.style.setProperty("--bg-y", `${y}px`);
        card.style.setProperty("--bg-near", near.toFixed(3));
        card.style.setProperty("--bg-hot", inside ? "1" : "0");
      }
    };
    const tick = (now: number) => {
      if (!wave) return;
      const age = (now - wave.t0) / 700;
      const list = cards();
      if (age >= 1) { list.forEach((c) => { c.style.setProperty("--bg-wa", "0"); }); wave = null; return; }
      const ring = age * 700;
      for (const card of list) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--bg-wx", `${wave.x - r.left}px`);
        card.style.setProperty("--bg-wy", `${wave.y - r.top}px`);
        card.style.setProperty("--bg-wr", `${ring.toFixed(1)}px`);
        card.style.setProperty("--bg-wa", (1 - age).toFixed(3));
      }
      raf = requestAnimationFrame(tick);
    };
    const onDown = (event: PointerEvent) => {
      if (reduced || !(event.target as Element).closest(selector)) return;
      wave = { x: event.clientX, y: event.clientY, t0: performance.now() };
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", clear);
    root.addEventListener("pointerdown", onDown);
    return () => { cancelAnimationFrame(raf); root.removeEventListener("pointermove", onMove); root.removeEventListener("pointerleave", clear); root.removeEventListener("pointerdown", onDown); };
  }, [rootRef, selector, radius]);
}
