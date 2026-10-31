"use client";

import { useState } from "react";
import { ActionSheet } from "@/components/quick-actions/quick-actions";
import { Button } from "@/components/ui/button";

/**
 * "Post update" for one initiative, from My Work: opens the same sheet +New does, with the
 * initiative already chosen. Posting clears an overdue update and any pending request for
 * it (the database resolves them), and the page refreshes.
 */
export function PostUpdateButton({
  reference,
  size = "sm",
  variant = "secondary",
}: {
  /** The initiative's record ID, e.g. INI-0042. */
  reference: string;
  size?: "sm" | "md";
  variant?: "primary" | "secondary";
}) {
  const [session, setSession] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size={size}
        variant={variant}
        aria-label={`Post update on ${reference}`}
        onClick={() => {
          setSession((n) => n + 1);
          setOpen(true);
        }}
      >
        Post update
      </Button>
      {session > 0 && (
        <ActionSheet
          key={session}
          action="update"
          open={open}
          onOpenChange={setOpen}
          pathname={`/initiatives/${reference}`}
        />
      )}
    </>
  );
}
