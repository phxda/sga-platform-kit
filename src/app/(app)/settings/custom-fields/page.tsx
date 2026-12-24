import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomFieldsEditor } from "@/components/settings/custom-fields-editor";
import { getAllCustomFieldDefs } from "@/server/queries/custom-fields";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Custom fields · SGA Platform" };

async function Content() {
  await connection();
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <h1 className="font-display text-title font-semibold">Custom fields</h1>
      <p className="max-w-[68ch] text-table text-ink-muted">
        A field you add appears on its forms, pages, tables, filters and reports
        right away. Archive a field to hide it and keep its values.
      </p>
      <CustomFieldsEditor defs={await getAllCustomFieldDefs(true)} />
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
