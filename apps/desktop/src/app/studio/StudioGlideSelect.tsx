import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";

/**
 * Hand-port of the React Bits GlideSelect behaviour: a chip that opens a pop-in menu,
 * a highlight pill that glides between rows, a check on the selected row, typeahead,
 * arrow/Home/End/Enter/Escape keys, outside-click close, and a label swap animation on change.
 */
export type GlideOption = { value: string; label: string; tag?: string };

export function StudioGlideSelect({ options, value, onChange, ariaLabel, placeholder = "Select…", width = 190 }: { options: GlideOption[]; value: string; onChange: (value: string, option: GlideOption) => void; ariaLabel: string; placeholder?: string; width?: number }) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const [active, setActive] = useState<number | null>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);
  const [swap, setSwap] = useState(0);
  const selected = options.findIndex((o) => o.value === value);
  const closeTimer = useRef<number>(0);

  const open = (viaKey?: boolean) => { window.clearTimeout(closeTimer.current); setActive(selected >= 0 ? selected : viaKey ? 0 : null); setPhase("open"); };
  const close = (instant?: boolean) => { setActive(null); window.clearTimeout(closeTimer.current); if (instant) { setPhase("closed"); return; } setPhase("closing"); closeTimer.current = window.setTimeout(() => setPhase("closed"), 130); };
  const pick = (i: number) => { const o = options[i]; if (!o) { close(true); return; } if (o.value !== value) { onChange(o.value, o); setSwap((n) => n + 1); } close(true); (rootRef.current?.querySelector(".studio-gs-trigger") as HTMLElement | null)?.focus(); };

  useLayoutEffect(() => {
    if (phase !== "open" || active === null) { setPill(null); return; }
    const row = rowRefs.current[active];
    if (row) setPill({ top: row.offsetTop, height: row.offsetHeight });
  }, [active, phase]);

  useEffect(() => {
    if (phase === "closed") return;
    const down = (event: PointerEvent) => { if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) close(); };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [phase]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const n = options.length; const cur = active ?? Math.max(0, selected);
    if (phase !== "open") { if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); open(true); } return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive(Math.min(n - 1, Math.max(0, active === null ? cur : cur + (e.key === "ArrowDown" ? 1 : -1)))); }
    else if (e.key === "Home" || e.key === "End") { e.preventDefault(); setActive(e.key === "Home" ? 0 : n - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(cur); }
    else if (e.key === "Escape" || e.key === "Tab") { if (e.key === "Escape") e.preventDefault(); close(true); }
    else if (e.key.length === 1) { const c = e.key.toLowerCase(); for (let k = 1; k <= n; k++) { const i = (cur + k) % n; if (options[i].label.toLowerCase().startsWith(c)) { setActive(i); break; } } }
  };

  return <div ref={rootRef} className="studio-gs" data-state={phase} style={{ ["--gs-w" as string]: `${width}px` }}>
    <button type="button" role="combobox" aria-haspopup="listbox" aria-expanded={phase === "open"} aria-controls={`${id}-list`} aria-label={ariaLabel} className="studio-gs-trigger" onClick={() => { if (phase === "open") close(); else open(false); }} onKeyDown={onKey}>
      <span className="studio-gs-label" key={swap} data-empty={selected < 0 ? "" : undefined}>{selected >= 0 ? options[selected].label : placeholder}</span>
      <ChevronDown size={14} strokeWidth={2} className="studio-gs-chev" aria-hidden="true" />
    </button>
    {phase !== "closed" ? <div ref={menuRef} id={`${id}-list`} role="listbox" className="studio-gs-menu" data-state={phase === "open" ? "open" : "closed"}>
      {pill ? <span className="studio-gs-pill" style={{ transform: `translateY(${pill.top}px)`, height: pill.height }} aria-hidden="true" /> : null}
      {options.map((o, i) => <div key={o.value} ref={(el) => { rowRefs.current[i] = el; }} id={`${id}-${i}`} role="option" aria-selected={i === selected} className="studio-gs-row" onPointerEnter={() => setActive(i)} onClick={() => pick(i)}>
        <span className="studio-gs-name">{o.label}</span>{o.tag ? <span className="studio-gs-tag">{o.tag}</span> : null}
        <Check size={14} strokeWidth={2.2} className="studio-gs-check" style={{ visibility: i === selected ? "visible" : "hidden" }} />
      </div>)}
    </div> : null}
  </div>;
}
