import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ListEditor } from "@/components/settings/list-editor";
import { CONFIG_LISTS, GENERAL_CONFIG_LIST_KEYS } from "@/lib/config-lists";
import { getConfigList } from "@/server/queries/config-lists";
import { getInviteOptions } from "@/server/queries/members";
import { getListUsage } from "@/server/queries/settings";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Lists · SGA Platform" };

async function Content() {
  await connection();
  const [{ committees }, lists] = await Promise.all([
    getInviteOptions(),
    Promise.all(
      GENERAL_CONFIG_LIST_KEYS.map(async (key) => ({
        key,
        entries: await getConfigList(key, true),
        usage: await getListUsage(key),
      })),
    ),
  ]);
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <h1 className="font-display text-title font-semibold">Lists</h1>
      <p className="max-w-[68ch] text-table text-ink-muted">
        Statuses, outcomes, categories and channels. A change shows in every
        picker, badge and report on the next page load. An entry that records
        use can be archived, or its records moved to another entry before it is
        deleted.
      </p>
      {lists.map(({ key, entries, usage }) => (
        <ListEditor
          key={key}
          spec={CONFIG_LISTS[key]}
          entries={entries}
          usage={usage}
          committees={committees}
        />
      ))}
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
