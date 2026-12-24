import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { parseCustomFieldFilters } from "@/lib/custom-fields/filters";
import { valuesOf } from "@/lib/custom-fields/types";
import { devToolsAllowed } from "@/lib/dev-tools";
import { createClient } from "@/lib/supabase/server";
import {
  getCustomFieldDefs,
  matchCustomFieldIds,
} from "@/server/queries/custom-fields";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { FieldLab } from "./lab";

export const metadata: Metadata = {
  title: "Custom fields",
  robots: { index: false },
};

type SearchParams = Record<string, string | string[] | undefined>;

async function Guarded({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Read APP_ENV on every request, so a build made for one environment can't expose this page in another.
  await connection();
  if (!devToolsAllowed(process.env)) notFound();
  const access = await getMyAccess();
  if (access.memberId === null) redirect("/auth/deactivated");

  const params = await searchParams;
  const [defs, members] = await Promise.all([
    getCustomFieldDefs("initiative"),
    getMemberDirectory(),
  ]);
  const filters = parseCustomFieldFilters(params, defs);
  const ids = await matchCustomFieldIds("initiative", filters);

  const supabase = await createClient();
  let query = supabase
    .from("initiatives")
    .select("id, ref, title, custom_fields")
    .order("ref")
    .limit(25);
  if (ids) query = query.in("id", ids);
  const { data } = await query;
  const rows = (data ?? []).map((row) => ({
    id: row.id,
    ref: row.ref,
    title: row.title,
    customFields: valuesOf(row.custom_fields),
  }));

  // The record the form and page sections edit: the first initiative, unfiltered.
  const { data: first } = await supabase
    .from("initiatives")
    .select("id, ref, title, custom_fields")
    .order("ref")
    .limit(1)
    .maybeSingle();

  return (
    <FieldLab
      defs={defs}
      members={members}
      rows={rows}
      filters={filters}
      record={
        first
          ? {
              id: first.id,
              ref: first.ref,
              title: first.title,
              customFields: valuesOf(first.custom_fields),
            }
          : null
      }
    />
  );
}

/**
 * Custom fields lab (local development only): every surface that shows initiative custom
 * fields, fed by live definitions, so adding a field can be seen to reach all of them
 * with no deploy. The real screens arrive in 3.6 (form), 3.7 (page) and 3.8 (table).
 */
export default function CustomFieldsLabPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={null}>
      <Guarded searchParams={searchParams} />
    </Suspense>
  );
}
