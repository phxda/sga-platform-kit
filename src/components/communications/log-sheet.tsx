"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import {
  loadLogFormData,
  type LogFormData,
} from "@/server/actions/communications";
import { CommunicationLogForm } from "./log-form";

/**
 * "Log communication" in a side sheet over whatever page is open (design brief: create in
 * a sheet, pre-link the record on screen). The form's lists load when the sheet opens, so
 * pages that merely offer it pay nothing. `pathname` decides what is pre-linked.
 */
export function LogCommunicationSheet({
  open,
  onOpenChange,
  pathname,
  variant = "communication",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname: string;
  /** "meeting": Record meeting outcome (the Meeting channel preselected). */
  variant?: "communication" | "meeting";
}) {
  const router = useRouter();
  const [data, setData] = useState<LogFormData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Each opening starts a new form (fresh defaults, fresh pre-link).
  const [session, setSession] = useState(0);

  useEffect(() => {
    if (!open) return;
    let current = true;
    // Loading the form's lists when the sheet opens: an external system, not derived state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(null);
    setError(null);
    setSession((n) => n + 1);
    void loadLogFormData(pathname).then((result) => {
      if (!current) return;
      if (result.ok) setData(result.data);
      else setError(result.error.message);
    });
    return () => {
      current = false;
    };
  }, [open, pathname]);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        variant === "meeting" ? "Record meeting outcome" : "Log communication"
      }
      description={
        variant === "meeting"
          ? "Who you met, what happened and where it stands."
          : "Five fields. Everything else is under Add details."
      }
    >
      {error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
      {!error && !data && (
        <p role="status" className="text-table text-ink-muted">
          Loading the form
        </p>
      )}
      {data && (
        <CommunicationLogForm
          key={session}
          data={data}
          variant={variant}
          onCancel={() => onOpenChange(false)}
          onLogged={() => {
            onOpenChange(false);
            router.refresh();
          }}
        />
      )}
    </Sheet>
  );
}
