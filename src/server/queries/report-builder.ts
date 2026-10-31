import "server-only";
import { cache } from "react";
import type { ActionError } from "@/lib/action-result";
import type { Json } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import { ENTITY_CUSTOM_FIELDS } from "@/lib/report-builder";
import {
  reportDefinitionSchema,
  reportResultSchema,
  type ReportDefinition,
  type ReportResult,
} from "@/lib/schemas/report-definition";
import { createClient } from "@/lib/supabase/server";
import type { FilterBarOptions } from "@/components/filters/filter-bar";
import { reportFilterOptions } from "@/components/reports/filter-options";
import type { CommStatusKind } from "@/lib/communications";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import type { OptionSources } from "@/lib/report-builder";
import type { StatusKind } from "@/lib/status-kinds";
import { getConfigList } from "@/server/queries/config-lists";
import {
  getAllCustomFieldDefs,
  getCustomFieldDefs,
} from "@/server/queries/custom-fields";
import { getDefaultPeriod } from "@/server/queries/filters";
import { getInitiativeListOptions } from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";

// The custom report builder's reads (task 7.2). Everything runs under the signed-in member's
// session: public.run_report is security invoker, so row security decides which records a
// report can see, and it refuses anyone without the Reports tab (42501). Task 7.3's exports
// reuse `runReport` with the same definition.

export type RunOutcome =
  { ok: true; result: ReportResult } | { ok: false; error: ActionError };

/** The active custom fields a definition of this record type may name. */
export async function customFieldDefsFor(entity: ReportDefinition["entity"]) {
  const cf = ENTITY_CUSTOM_FIELDS[entity];
  return cf ? getCustomFieldDefs(cf) : [];
}

/**
 * Validates `input` as a definition: Zod, against the record type's active custom fields.
 * `runReport` calls it on every run, saved definitions included.
 */
export async function parseDefinition(
  input: unknown,
): Promise<
  { ok: true; definition: ReportDefinition } | { ok: false; error: ActionError }
> {
  // The custom fields depend on the record type, so read it first, then validate in full.
  const entity =
    input && typeof input === "object" && "entity" in input
      ? (input as { entity: unknown }).entity
      : undefined;
  const defs =
    typeof entity === "string" && Object.hasOwn(ENTITY_CUSTOM_FIELDS, entity)
      ? await customFieldDefsFor(entity as ReportDefinition["entity"])
      : [];
  const parsed = reportDefinitionSchema(defs).safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "invalid",
        message:
          parsed.error.issues[0]?.message ??
          "This report is not one the builder can run.",
      },
    };
  }
  return { ok: true, definition: parsed.data };
}

export async function runReport(
  input: unknown,
  now?: Date,
): Promise<RunOutcome> {
  const parsed = await parseDefinition(input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("run_report", {
    p_definition: parsed.definition as unknown as Json,
    ...(now ? { p_now: now.toISOString() } : {}),
  });
  if (error) {
    if (error.code === "22023")
      return { ok: false, error: { code: "invalid", message: error.message } };
    if (error.code === "57014")
      return {
        ok: false,
        error: {
          code: "invalid",
          message:
            "This report took too long to run. Narrow the period or the filters and try again.",
        },
      };
    if (error.code === "42501")
      return {
        ok: false,
        error: {
          code: "forbidden",
          message:
            "Custom reports are part of Reports and Analytics, which is for Leadership.",
        },
      };
    return { ok: false, error: toActionError(error) };
  }
  const result = reportResultSchema.safeParse(data);
  if (!result.success)
    return {
      ok: false,
      error: {
        code: "unknown",
        message: "The report came back in a shape the builder cannot show.",
      },
    };
  return { ok: true, result: result.data };
}

export type SavedReport = {
  id: string;
  name: string;
  definition: unknown;
  ownerId: string;
  ownerName: string;
  updatedAt: string;
};

const SAVED_COLUMNS =
  "id, name, definition, owner_id, updated_at, owner:members!saved_reports_owner_id_fkey(display_name)";

type SavedRow = {
  id: string;
  name: string;
  definition: Json;
  owner_id: string;
  updated_at: string;
  owner: { display_name: string } | null;
};

function toSaved(row: SavedRow): SavedReport {
  return {
    id: row.id,
    name: row.name,
    definition: row.definition,
    ownerId: row.owner_id,
    ownerName: row.owner?.display_name ?? "A former member",
    updatedAt: row.updated_at,
  };
}

/** Every saved report the member can read (anyone with the Reports tab reads them all). */
export const listSavedReports = cache(async (): Promise<SavedReport[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_reports")
    .select(SAVED_COLUMNS)
    .order("name")
    .limit(500);
  if (error) throw new Error(`saved_reports: ${error.message}`);
  return ((data ?? []) as unknown as SavedRow[]).map(toSaved);
});

export async function getSavedReport(id: string): Promise<SavedReport | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_reports")
    .select(SAVED_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`saved_reports: ${error.message}`);
  return data ? toSaved(data as unknown as SavedRow) : null;
}

export type BuilderContext = {
  sources: OptionSources;
  filterOptions: FilterBarOptions;
  /** Active custom fields of every record type. */
  defs: CustomFieldDef[];
  members: MemberChoice[];
  defaultPeriod: { from: string; to: string };
  /** Status ids with their kinds, so status values show as StatusBadge. */
  initiativeStatusKinds: Record<string, StatusKind>;
  communicationStatusKinds: Record<string, CommStatusKind>;
  memberId: string | null;
  saved: SavedReport[];
};

/** Everything the builder needs besides the report itself. */
export async function getBuilderContext(): Promise<BuilderContext> {
  const [
    options,
    categories,
    channels,
    commStatuses,
    statuses,
    defs,
    members,
    defaultPeriod,
    access,
    saved,
  ] = await Promise.all([
    getInitiativeListOptions(),
    getConfigList("categories", true),
    getConfigList("communication_channels", true),
    getConfigList("communication_statuses", true),
    getConfigList("initiative_statuses", true),
    getAllCustomFieldDefs(false),
    getMemberDirectory(),
    getDefaultPeriod(),
    getMyAccess(),
    listSavedReports(),
  ]);
  const choices = (rows: { id: string; label: string }[]) =>
    rows.map((r) => ({ value: r.id, label: r.label }));
  return {
    sources: {
      member: members.map((m) => ({
        value: m.id,
        label: m.active ? m.name : `${m.name} (former)`,
      })),
      committee: options.committees.map((c) => ({
        value: c.id,
        label: c.name,
      })),
      initiative_status: choices(statuses),
      category: choices(categories),
      outcome: options.outcomes.map((o) => ({ value: o.id, label: o.label })),
      contact: options.contacts.map((c) => ({ value: c.id, label: c.name })),
      department: options.departments.map((d) => ({
        value: d.id,
        label: d.name,
      })),
      channel: choices(channels),
      communication_status: choices(commStatuses),
    },
    filterOptions: reportFilterOptions(options),
    defs,
    members,
    defaultPeriod,
    initiativeStatusKinds: Object.fromEntries(
      statuses.map((s) => [s.id, s.kind as StatusKind]),
    ),
    communicationStatusKinds: Object.fromEntries(
      commStatuses.map((s) => [s.id, s.kind as CommStatusKind]),
    ),
    memberId: access.memberId,
    saved,
  };
}
