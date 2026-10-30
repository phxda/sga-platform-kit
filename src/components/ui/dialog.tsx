"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useRestoreFocus } from "./use-restore-focus";

/** Centered dialog. Used only for abandoning, which asks for a reason. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const restoreFocus = useRestoreFocus(open);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-scrim" />
        <RadixDialog.Content
          onCloseAutoFocus={restoreFocus}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 animate-fade-in flex-col rounded-sheet border border-line bg-surface-raised shadow-popover"
        >
          <div className="flex flex-col gap-2 px-5 pt-5">
            <RadixDialog.Title className="font-display text-section font-semibold text-ink">
              {title}
            </RadixDialog.Title>
            {description ? (
              <RadixDialog.Description className="text-body text-ink-muted">
                {description}
              </RadixDialog.Description>
            ) : (
              <RadixDialog.Description className="sr-only">
                {title}
              </RadixDialog.Description>
            )}
          </div>
          {children && (
            <div className="overflow-y-auto px-5 pt-4">{children}</div>
          )}
          {footer && (
            <div className="flex justify-end gap-2 px-5 py-4">{footer}</div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
