"use client";

import { useEffect } from "react";

/**
 * Sets `data-hydrated` on <html> once React has attached its event handlers. End-to-end
 * tests wait for it before interacting, because a click that lands before hydration is
 * silently lost (or submits a form natively).
 */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  return null;
}
