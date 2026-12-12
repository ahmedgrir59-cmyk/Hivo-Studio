import { useEffect, useRef } from "react";

/**
 * Shared "click anywhere else to close" for popovers, menus and dropdowns.
 * - Closes on a pointerdown outside every element matching `insideSelector`
 *   (the popover and its opener), so the outside click still reaches whatever
 *   was clicked, and clicking another opener switches cleanly.
 * - Closes on Escape.
 */
export function useDismiss(active: boolean, insideSelector: string, onDismiss: () => void) {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(insideSelector)) return;
      dismissRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active, insideSelector]);
}
