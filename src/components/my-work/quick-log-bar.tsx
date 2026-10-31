"use client";

import { useState } from "react";
import { ActionSheet } from "@/components/quick-actions/quick-actions";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { quickAction, type QuickActionKey } from "@/lib/quick-actions";

/** The ways to log work from My Work, in the order a senator reaches for them. */
const BAR_ACTIONS: readonly QuickActionKey[] = [
  "communication",
  "meeting",
  "follow-up",
  "update",
];

/**
 * "A quick way to log work" (spec, Personal Workspace): the four routine logs as buttons
 * that open the same side sheets as +New, over this page. Only what the member's tier may
 * use is offered; the database still decides.
 */
export function QuickLogBar({
  actions,
}: {
  actions: readonly QuickActionKey[];
}) {
  const [active, setActive] = useState<{
    key: QuickActionKey;
    session: number;
    open: boolean;
  } | null>(null);
  const offered = BAR_ACTIONS.filter((key) => actions.includes(key));
  if (offered.length === 0) return null;
  return (
    <>
      <Panel aria-label="Quick log" className="px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-table font-semibold text-ink">Log your work</p>
          <div className="flex flex-wrap gap-2">
            {offered.map((key, index) => (
              <Button
                key={key}
                size="sm"
                variant={index === 0 ? "primary" : "secondary"}
                onClick={() =>
                  setActive((current) => ({
                    key,
                    open: true,
                    session: (current?.session ?? 0) + 1,
                  }))
                }
              >
                {quickAction(key).label}
              </Button>
            ))}
          </div>
        </div>
      </Panel>
      {active && (
        <ActionSheet
          key={active.session}
          action={active.key}
          open={active.open}
          onOpenChange={(open) =>
            setActive((current) => (current ? { ...current, open } : current))
          }
          pathname="/my-work"
        />
      )}
    </>
  );
}
