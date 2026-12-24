import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { FinanceSettingsForm } from "@/components/settings/finance-settings-form";
import { ListEditor } from "@/components/settings/list-editor";
import { CONFIG_LISTS } from "@/lib/config-lists";
import { getConfigList } from "@/server/queries/config-lists";
import { getListUsage, getSettings } from "@/server/queries/settings";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Finance settings · SGA Platform" };

async function Content() {
  await connection();
  const [settings, entries, usage] = await Promise.all([
    getSettings(),
    getConfigList("finance_statuses", true),
    getListUsage("finance_statuses"),
  ]);
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <h1 className="font-display text-title font-semibold">Finance</h1>
      <p className="max-w-[68ch] text-table text-ink-muted">
        The statuses a finance request moves through, and when one counts as
        stalled. Each status maps to a fixed kind, so renaming or adding a
        status never changes what is counted as open, approved or paid. A status
        that requests use can be archived, or its requests moved to another
        status before it is deleted.
      </p>
      <FinanceSettingsForm stallDays={settings.finance_stall_days} />
      <ListEditor
        spec={CONFIG_LISTS.finance_statuses}
        entries={entries}
        usage={usage}
        committees={[]}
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
