// Editable lists (ARCHITECTURE.md 3.1 "Fixed sets are enums, editable lists are tables").
// One registry describes every list, so the same queries, Server Actions and Settings
// screens (8.1) handle all of them. Each entry maps to a fixed kind where metrics need
// one, so renaming or adding entries never breaks counts.

import { z } from "zod";
import type { Database } from "@/lib/database.types";
import { DEFAULT_STATUS_LABEL, STATUS_KINDS } from "@/lib/status-kinds";

type Enums = Database["public"]["Enums"];

export const CONFIG_LIST_KEYS = [
  "initiative_statuses",
  "outcomes",
  "categories",
  "communication_channels",
  "communication_statuses",
  "finance_statuses",
] as const;
export type ConfigListKey = (typeof CONFIG_LIST_KEYS)[number];

export type ConfigListSpec = {
  key: ConfigListKey;
  /** Settings heading. */
  title: string;
  /** One entry, in a sentence: "Add a status". */
  noun: string;
  labelMax: number;
  /** The fixed kinds an entry maps to, in order, with their labels. */
  kinds?: readonly { value: string; label: string }[];
  /** Kinds that close a record; an entry of these kinds can't be the default. */
  closedKinds?: readonly string[];
  hasDefault: boolean;
  hasDescription: boolean;
  /** Categories: the committee an entry stands for (null for Other). */
  hasCommittee: boolean;
};

const CHANNEL_KIND_LABELS: Record<Enums["channel_kind"], string> = {
  email: "Email",
  meeting: "Meeting",
  call: "Call",
  other: "Other",
};

const COMM_STATUS_KIND_LABELS: Record<Enums["comm_status_kind"], string> = {
  awaiting_response: "Awaiting response",
  responded: "Responded",
  follow_up: "Follow-up needed",
  closed: "Closed",
};

const FINANCE_KIND_LABELS: Record<Enums["finance_status_kind"], string> = {
  requested: "Requested",
  in_review: "In review",
  approved: "Approved",
  paid: "Paid",
  denied: "Denied",
  withdrawn: "Withdrawn",
};

const kindsOf = <K extends string>(
  labels: Record<K, string>,
  order: readonly K[],
) => order.map((value) => ({ value, label: labels[value] }));

export const CONFIG_LISTS: Record<ConfigListKey, ConfigListSpec> = {
  initiative_statuses: {
    key: "initiative_statuses",
    title: "Initiative statuses",
    noun: "status",
    labelMax: 60,
    kinds: kindsOf(DEFAULT_STATUS_LABEL, STATUS_KINDS),
    closedKinds: ["done", "discontinued"],
    hasDefault: true,
    hasDescription: true,
    hasCommittee: false,
  },
  outcomes: {
    key: "outcomes",
    title: "Outcomes",
    noun: "outcome",
    labelMax: 80,
    hasDefault: false,
    hasDescription: true,
    hasCommittee: false,
  },
  categories: {
    key: "categories",
    title: "Categories",
    noun: "category",
    labelMax: 120,
    hasDefault: false,
    hasDescription: true,
    hasCommittee: true,
  },
  communication_channels: {
    key: "communication_channels",
    title: "Communication channels",
    noun: "channel",
    labelMax: 60,
    kinds: kindsOf(CHANNEL_KIND_LABELS, ["email", "meeting", "call", "other"]),
    hasDefault: true,
    hasDescription: false,
    hasCommittee: false,
  },
  communication_statuses: {
    key: "communication_statuses",
    title: "Communication statuses",
    noun: "status",
    labelMax: 60,
    kinds: kindsOf(COMM_STATUS_KIND_LABELS, [
      "awaiting_response",
      "responded",
      "follow_up",
      "closed",
    ]),
    closedKinds: ["closed"],
    hasDefault: true,
    hasDescription: false,
    hasCommittee: false,
  },
  finance_statuses: {
    key: "finance_statuses",
    title: "Finance statuses",
    noun: "status",
    labelMax: 60,
    kinds: kindsOf(FINANCE_KIND_LABELS, [
      "requested",
      "in_review",
      "approved",
      "paid",
      "denied",
      "withdrawn",
    ]),
    closedKinds: ["paid", "denied", "withdrawn"],
    hasDefault: true,
    hasDescription: true,
    hasCommittee: false,
  },
};

/** Lists the Settings > Lists screen shows. Finance statuses have their own Finance section. */
export const GENERAL_CONFIG_LIST_KEYS = CONFIG_LIST_KEYS.filter(
  (key) => key !== "finance_statuses",
);

/** One entry of any list, in the shape every list screen and picker uses. */
export type ConfigListEntry = {
  id: string;
  label: string;
  kind: string | null;
  description: string | null;
  committeeId: string | null;
  sortOrder: number;
  isDefault: boolean;
  isArchived: boolean;
};

/** Columns to select for each list (only those the table has). */
export function configListColumns(spec: ConfigListSpec): string {
  return [
    "id",
    "label",
    spec.kinds && "kind",
    spec.hasDescription && "description",
    spec.hasCommittee && "committee_id",
    "sort_order",
    spec.hasDefault && "is_default",
    "is_archived",
  ]
    .filter(Boolean)
    .join(", ");
}

export function toConfigListEntry(
  row: Record<string, unknown>,
): ConfigListEntry {
  return {
    id: String(row.id),
    label: String(row.label),
    kind: typeof row.kind === "string" ? row.kind : null,
    description: typeof row.description === "string" ? row.description : null,
    committeeId: typeof row.committee_id === "string" ? row.committee_id : null,
    sortOrder: typeof row.sort_order === "number" ? row.sort_order : 0,
    isDefault: row.is_default === true,
    isArchived: row.is_archived === true,
  };
}

/** Entries in display order. */
export function sortEntries(entries: ConfigListEntry[]): ConfigListEntry[] {
  return [...entries].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
  );
}

/** The entry a new record starts with: the default, else the first open one. */
export function defaultEntry(
  spec: ConfigListSpec,
  entries: ConfigListEntry[],
): ConfigListEntry | null {
  const live = sortEntries(entries.filter((e) => !e.isArchived));
  return (
    live.find((e) => e.isDefault) ??
    live.find((e) => !spec.closedKinds?.includes(e.kind ?? "")) ??
    null
  );
}

// ---------------------------------------------------------------------------------------
// Schemas for the list Server Actions
// ---------------------------------------------------------------------------------------

export const configListKeySchema = z.enum(CONFIG_LIST_KEYS);

/** Create or update an entry. Fields a list doesn't have are refused. */
export function configListEntrySchema(
  spec: ConfigListSpec,
  mode: "create" | "update",
) {
  const label = z
    .string()
    .trim()
    .min(1, `Name the ${spec.noun}`)
    .max(spec.labelMax, `Keep it under ${spec.labelMax} characters`);
  const kinds = spec.kinds?.map((k) => k.value) ?? [];
  const kind = z
    .string()
    .refine((value) => kinds.includes(value), "Choose one of the kinds");
  const optional = <T extends z.ZodType>(schema: T) =>
    mode === "create" ? schema : schema.optional();

  return z
    .object({
      label: optional(label),
      kind: spec.kinds
        ? mode === "create"
          ? kind
          : kind.optional()
        : z.undefined().optional(),
      description: spec.hasDescription
        ? z
            .string()
            .trim()
            .max(1000, "Keep the description under 1,000 characters")
            .nullable()
            .optional()
            .transform((v) => (v === undefined ? undefined : v || null))
        : z.undefined().optional(),
      committeeId: spec.hasCommittee
        ? z.guid().nullable().optional()
        : z.undefined().optional(),
    })
    .strict();
}

/** The table columns for parsed entry input. */
export function toConfigListRow(input: {
  label?: string;
  kind?: string;
  description?: string | null;
  committeeId?: string | null;
}): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (input.label !== undefined) row.label = input.label;
  if (input.kind !== undefined) row.kind = input.kind;
  if (input.description !== undefined) row.description = input.description;
  if (input.committeeId !== undefined) row.committee_id = input.committeeId;
  return row;
}
