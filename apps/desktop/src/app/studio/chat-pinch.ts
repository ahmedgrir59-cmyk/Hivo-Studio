// Independent, cursor-anchored pinch zoom for the scrollable conversation only.
const MIN = .5;
const MAX = 2;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const properties = ["zoom", "width", "min-width", "max-width", "margin-inline", "align-self", "box-sizing", "overflow-anchor"] as const;
type Saved = Map<string, [string, string]>;
function saveStyle(el: HTMLElement, names: readonly string[]): Saved {
  return new Map(names.map(name => [name, [el.style.getPropertyValue(name), el.style.getPropertyPriority(name)]]));
}
function restoreStyle(el: HTMLElement, saved: Saved) {
  saved.forEach(([value, priority], name) => value ? el.style.setProperty(name, value, priority) : el.style.removeProperty(name));
}
function set(el: HTMLElement, name: string, value: string) { el.style.setProperty(name, value, "important"); }
function widthOf(el: HTMLElement) {
  const css = getComputedStyle(el);
  return Math.max(1, el.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0));
}
function pageScale(el: HTMLElement) { return el.getBoundingClientRect().width / Math.max(1, el.offsetWidth) || 1; }
function feedFor(scroller: HTMLElement) { return scroller.querySelector<HTMLElement>(":scope > .thread-feed"); }
export function installChatPinch(win: Window = window) {
  let physicalCtrl = false;
  let active: { scroller: HTMLElement; feed: HTMLElement; saved: Saved; scrollSaved: Saved; scale: number; observer: ResizeObserver | null } | null = null;
  function reset() {
    if (!active) return;
    const { scroller, feed, saved, scrollSaved, observer } = active;
    active = null;
    observer?.disconnect();
    restoreStyle(feed, saved);
    restoreStyle(scroller, scrollSaved);
    scroller.scrollLeft = 0;
  }
  function layout() {
    if (!active) return;
    const { scroller, feed, scale } = active;
    if (!scroller.isConnected || !feed.isConnected) { reset(); return; }
    const available = widthOf(scroller);
    // Preserve the readable original layout width, then enlarge its physical scroll extent.
    const base = Math.min(1000, available);
    set(feed, "width", `${base}px`);
    set(feed, "min-width", `${base}px`);
    set(feed, "max-width", "none");
    set(feed, "box-sizing", "border-box");
    set(feed, "zoom", String(scale));
    set(feed, "align-self", base * scale > available ? "flex-start" : "center");
    set(feed, "margin-inline", "0");
    set(feed, "overflow-anchor", "none");
    set(scroller, "overflow-x", "auto");
    set(scroller, "overflow-anchor", "none");
  }
  function zoomAt(scroller: HTMLElement, feed: HTMLElement, e: WheelEvent) {
    if (active && (active.scroller !== scroller || active.feed !== feed)) reset();
    const oldScale = active?.scale ?? 1;
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
    if (!Number.isFinite(delta) || !delta) return;
    const next = clamp(oldScale * Math.exp(-clamp(delta, -250, 250) * .008), MIN, MAX);
    const oldRect = feed.getBoundingClientRect();
    // Work in visual screen coordinates, even when keyboard page zoom is also applied.
    const x = (e.clientX - oldRect.left) / oldScale;
    const y = (e.clientY - oldRect.top) / oldScale;
    if (!active) {
      active = { scroller, feed, saved: saveStyle(feed, properties), scrollSaved: saveStyle(scroller, ["overflow-x", "overflow-anchor"]), scale: 1, observer: null };
      if (typeof ResizeObserver !== "undefined") {
        active.observer = new ResizeObserver(layout);
        active.observer.observe(scroller);
      }
    }
    active.scale = Math.abs(next - 1) < .005 ? 1 : next;
    if (active.scale === 1) reset(); else layout();
    const scale = active?.scale ?? 1;
    const rect = feed.getBoundingClientRect();
    const unit = pageScale(scroller);
    // scrollBy uses CSS pixels; positive horizontal deltas move toward the physical right in both LTR and RTL.
    scroller.scrollBy({ left: (rect.left + x * scale - e.clientX) / unit, top: (rect.top + y * scale - e.clientY) / unit, behavior: "instant" });
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Control" || e.code === "ControlLeft" || e.code === "ControlRight") physicalCtrl = true;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "0" || e.code === "Numpad0")) reset();
  };
  const onKeyUp = (e: KeyboardEvent) => { if (e.key === "Control" || !e.ctrlKey) physicalCtrl = false; };
  const onBlur = () => { physicalCtrl = false; };
  const onWheel = (e: WheelEvent) => {
    // Chromium/WebView2 exposes touchpad pinch as ctrl+wheel, without physical Ctrl keydown.
    // A physical Ctrl+mouse wheel retains the existing global page-zoom behavior.
    if (!e.ctrlKey || physicalCtrl || e.metaKey || e.altKey || !e.cancelable) return;
    const target = e.target instanceof Element ? e.target : null;
    const shell = target?.closest(".studio-shell");
    const scroller = target?.closest<HTMLElement>(".studio-conversation");
    const feed = scroller && feedFor(scroller);
    if (!shell?.querySelector(".studio-conversation")) return; // preserve existing behavior on home/locked screens
    // Do not let a pinch over the navigation or composer scale the entire window.
    e.preventDefault(); e.stopImmediatePropagation();
    if (scroller && feed) zoomAt(scroller, feed, e);
  };
  win.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("keyup", onKeyUp, true);
  win.addEventListener("blur", onBlur);
  win.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return { reset, dispose() {
    win.removeEventListener("keydown", onKeyDown, true);
    win.removeEventListener("keyup", onKeyUp, true);
    win.removeEventListener("blur", onBlur);
    win.removeEventListener("wheel", onWheel, true);
    reset();
  } };
}
