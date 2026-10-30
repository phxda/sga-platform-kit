import { useLayoutEffect, useRef } from "react";

/**
 * Sheets and dialogs here are opened by state, not by a Radix Trigger, so
 * Radix doesn't know where to return focus. Remember the opener and put focus
 * back when the overlay closes.
 */
export function useRestoreFocus(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // Layout effects run before Radix moves focus into the overlay.
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  return (event: Event) => {
    if (opener.current?.isConnected) {
      event.preventDefault();
      opener.current.focus();
    }
  };
}
