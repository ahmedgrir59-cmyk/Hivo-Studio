import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";

export function StudioDialog({ title, children, onClose, onBack, backLabel }: { title: string; children: ReactNode; onClose: () => void; onBack?: () => void; backLabel?: string }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLButtonElement>("button")?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); closeRef.current(); }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href], [tabindex="0"]')];
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const handlePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && (dialog?.contains(target) || target.closest("[data-sidebar-overflow]"))) return;
      closeRef.current();
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("pointerdown", handlePointer, true);
    return () => { document.removeEventListener("keydown", handleKey); document.removeEventListener("pointerdown", handlePointer, true); previous?.focus(); };
  }, []);
  return <div className="modal-backdrop studio-dialog-backdrop">
    <div ref={dialogRef} className="studio-dialog" role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="frame-icon-button" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></header>
      {children}
    </div>
  </div>;
}
