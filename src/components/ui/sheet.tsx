"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import * as RadixDialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";
import { IconButton } from "./button";
import { useRestoreFocus } from "./use-restore-focus";

/**
 * Right-side sheet for creating and editing: 32rem wide, full screen under
 * 768px. Header with title and close, scrolling body, sticky footer.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  draftState,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Buttons on the right of the footer: Cancel and the primary action. */
  footer?: ReactNode;
  /** Left of the footer, e.g. "Draft saved". */
  draftState?: ReactNode;
  /** Runs first when the sheet closes; `preventDefault()` keeps focus where it is (the +New
   * menu, when the chosen action's sheet is taking over). */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const restoreFocus = useRestoreFocus(open);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-scrim" />
        <RadixDialog.Content
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            if (!event.defaultPrevented) restoreFocus(event);
          }}
          // Start in the first field rather than on Close, as a quick log expects.
          onOpenAutoFocus={(event) => {
            const first = body.current?.querySelector<HTMLElement>(
              "input, textarea, select, button, [tabindex]",
            );
            if (first) {
              event.preventDefault();
              first.focus();
            }
          }}
          className="fixed inset-y-0 right-0 z-50 flex w-full animate-sheet-in flex-col bg-surface-raised shadow-sheet md:w-[32rem] md:border-l md:border-line"
        >
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <RadixDialog.Title className="font-display text-section font-semibold text-ink">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="text-table text-ink-muted">
                  {description}
                </RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="sr-only">
                  {title}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <IconButton aria-label="Close" shortcut="Esc">
                <Cross2Icon aria-hidden="true" />
              </IconButton>
            </RadixDialog.Close>
          </header>
          <div ref={body} className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
            {children}
          </div>
          {(footer || draftState) && (
            <footer className="flex items-center justify-between gap-3 border-t border-line bg-surface-raised px-4 py-3 sm:px-5">
              <span className="text-caption text-ink-muted">{draftState}</span>
              <div className="flex items-center gap-2">{footer}</div>
            </footer>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
