import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { RemindersForm } from "@/components/settings/reminders-form";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import {
  getEscalationPositionIds,
  getSettings,
  listPositions,
} from "@/server/queries/settings";

export const metadata: Metadata = { title: "Reminders · SGA Platform" };

async function Content() {
  await connection();
  const [settings, selected, positions] = await Promise.all([
    getSettings(),
    getEscalationPositionIds(),
    listPositions(),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-title font-semibold">Reminders</h1>
      <p className="max-w-[68ch] text-table text-ink-muted">
        When an update or follow-up becomes overdue, the owner gets one
        reminder. If it is still overdue after the escalation delay, the people
        below are notified and the item appears in Needs attention.
      </p>
      <RemindersForm
        overdueUpdateDays={settings.overdue_update_days}
        escalationDelayDays={settings.escalation_delay_days}
        positions={positions
          .filter((p) => !p.is_archived || selected.includes(p.id))
          .map((p) => ({ id: p.id, name: p.name }))}
        selected={selected}
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
