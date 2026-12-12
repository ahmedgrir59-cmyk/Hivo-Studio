/**
 * Hand-port of the React Bits SpringCheck behaviour: the box fills with a springy scale,
 * the tick draws in, and the label dims. Hivo tokens drive the colours (see styles.css).
 */
export function StudioSpringCheck({ checked, onChange, ariaLabel, disabled }: { checked: boolean; onChange: (next: boolean) => void; ariaLabel: string; disabled?: boolean }) {
  return <button type="button" role="checkbox" aria-checked={checked} aria-label={ariaLabel} disabled={disabled} className={`studio-sc ${checked ? "is-on" : ""}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onChange(!checked); }}>
    <span className="studio-sc-press"><span className="studio-sc-box"><span className="studio-sc-fill" />
      <svg className="studio-sc-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} /></svg>
    </span></span>
  </button>;
}
