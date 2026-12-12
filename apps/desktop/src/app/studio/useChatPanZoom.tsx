import { useCallback, useLayoutEffect, useRef } from "react";
import { useUiZoom as useExistingUiZoom } from "./useUiZoom";
import { installChatPinch } from "./chat-pinch";

// Register the pinch handler before the existing page-zoom passive effects.
export function useUiZoom() {
  const pinch = useRef<ReturnType<typeof installChatPinch> | null>(null);
  useLayoutEffect(() => {
    const controller = installChatPinch();
    pinch.current = controller;
    return () => { controller.dispose(); pinch.current = null; };
  }, []);
  const existing = useExistingUiZoom();
  const reset = useCallback(() => { pinch.current?.reset(); existing.reset(); }, [existing.reset]);
  return { ...existing, reset };
}
export { ZoomControl } from "./useUiZoom";
