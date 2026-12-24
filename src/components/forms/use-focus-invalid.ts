import { useEffect, useRef } from "react";

const CONTROL =
  "input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)";

export function focusFirstControl(root: Element | null) {
  root?.querySelector<HTMLElement>(CONTROL)?.focus();
}

/**
 * Put the returned ref on a form and pass its field errors, a new object for each failed
 * submit: focus then goes to the first field marked invalid.
 */
export function useFocusInvalid(errors: object) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    const invalid = form.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    // A group of checkboxes is marked as a whole; its first box takes the focus.
    if (invalid?.matches(CONTROL)) invalid.focus();
    else focusFirstControl(invalid ?? null);
  }, [errors]);
  return form;
}
