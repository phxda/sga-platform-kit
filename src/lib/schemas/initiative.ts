// Zod schemas for creating, editing and abandoning initiatives (task 3.6). Forms hold text,
// so a lead or supporter is one string, "member:<id>" or "committee:<id>", and becomes
// { kind, id } once parsed. Ids use z.guid(): demo ids are not RFC 4122 variants.
// Rules the database also enforces (the outcome rule SG001, the abandon guard SG008) are
// mirrored so people see them before saving; the database stays the authority.

import { z } from "zod";
import type {
  CustomFieldDef,
  CustomFieldValues,
} from "@/lib/custom-fields/types";
import { fromIso, isValidYmd } from "@/lib/date-input";
import { customFieldsSchema } from "@/lib/schemas/custom-fields";
import type { StatusKind } from "@/lib/status-kinds";

export type OwnerRef = { kind: "member" | "committee"; id: string };

/** The form's text for an owner: "member:<id>" or "committee:<id>". */
export const ownerKey = (owner: OwnerRef) => `${owner.kind}:${owner.id}`;

const OWNER_KEY =
  /^(member|committee):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function parseOwnerKey(text: string): OwnerRef | null {
  const match = OWNER_KEY.exec(text.trim());
  return match ? { kind: match[1] as OwnerRef["kind"], id: match[2] } : null;
}

const ownerSchema = (missing: string) =>
  z
    .string()
    .trim()
    .min(1, missing)
    .transform((text, ctx) => {
      const owner = parseOwnerKey(text);
      if (!owner) {
        ctx.addIssue({ code: "custom", message: "Choose from the list" });
        return z.NEVER;
      }
      return owner;
    });

const optionalText = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${what} under ${max.toLocaleString("en-US")} characters`)
    .transform((v) => (v === "" ? null : v));

const optionalGuid = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.guid("Choose from the list").nullable());

const day = (message: string) =>
  z.string().refine((value) => {
    const ymd = fromIso(value);
    return ymd !== null && isValidYmd(ymd);
  }, message);

const optionalDay = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(day("Enter a valid date").nullable());

export type StatusOption = { id: string; kind: StatusKind };

export type InitiativeSchemaOptions = {
  mode: "create" | "update";
  defs: CustomFieldDef[];
  /** The record's stored custom field values, so unchanged ones stay valid (update). */
  initial?: CustomFieldValues;
  /** Every status, archived included, with its kind. */
  statuses: StatusOption[];
  /** The record's status before this edit (update). */
  currentStatusId?: string | null;
};

/**
 * Create and edit share one shape. Create takes open statuses only (completing and
 * abandoning come later); an edit may move to Completed with an outcome and explanation;
 * Abandoned is reached only through abandon (D7).
 */
export function initiativeSchema({
  mode,
  defs,
  initial = {},
  statuses,
  currentStatusId = null,
}: InitiativeSchemaOptions) {
  const kindOf = (id: string) => statuses.find((s) => s.id === id)?.kind;
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(1, "Give the initiative a title")
        .max(200, "Keep the title under 200 characters"),
      description: z
        .string()
        .trim()
        .min(1, "Describe what it should achieve and how you will know")
        .max(20000, "Keep this under 20,000 characters"),
      originatingMemberId: optionalGuid,
      lead: ownerSchema("Choose who is leading this"),
      coLeads: z.array(ownerSchema("Choose from the list")).default([]),
      supporters: z.array(ownerSchema("Choose from the list")).default([]),
      targetDate: day("Choose a target completion date"),
      startDate: optionalDay,
      statusId: z.guid("Choose a status"),
      categoryId: z.guid("Choose a category"),
      notes: optionalText(20000, "notes"),
      outcomeId: optionalGuid,
      outcomeExplanation: optionalText(5000, "the explanation"),
      customFields: customFieldsSchema(defs, { initial }).default({}),
    })
    .superRefine((value, ctx) => {
      const kind = kindOf(value.statusId);
      if (!kind) {
        ctx.addIssue({
          code: "custom",
          path: ["statusId"],
          message: "Choose a status",
        });
        return;
      }
      if (mode === "create" && (kind === "done" || kind === "discontinued")) {
        ctx.addIssue({
          code: "custom",
          path: ["statusId"],
          message: "Start with an open status. You can complete it later.",
        });
      }
      if (
        mode === "update" &&
        kind === "discontinued" &&
        value.statusId !== currentStatusId
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["statusId"],
          message: "Use Abandon to stop an initiative.",
        });
      }
      if (kind === "done") {
        if (!value.outcomeId) {
          ctx.addIssue({
            code: "custom",
            path: ["outcomeId"],
            message: "Choose an outcome to complete it",
          });
        }
        if (!value.outcomeExplanation) {
          ctx.addIssue({
            code: "custom",
            path: ["outcomeExplanation"],
            message: "Explain the outcome to complete it",
          });
        }
      }
      if (value.startDate && value.targetDate < value.startDate) {
        ctx.addIssue({
          code: "custom",
          path: ["targetDate"],
          message: "The target date can't be before the start date",
        });
      }
    })
    .transform((value) => {
      // One row per person or committee: the lead wins, then further leads, then supporters.
      const seen = new Set<string>([ownerKey(value.lead)]);
      const unique = (owners: OwnerRef[]) =>
        owners.filter((owner) => {
          const key = ownerKey(owner);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      const coLeads = unique(value.coLeads);
      const supporters = unique(value.supporters);
      return { ...value, coLeads, supporters };
    });
}

export type InitiativeInput = z.output<ReturnType<typeof initiativeSchema>>;

export const abandonSchema = z.object({
  id: z.guid(),
  outcomeId: z.guid("Choose an outcome"),
  reason: z
    .string()
    .trim()
    .min(1, "Say briefly why this is being abandoned")
    .max(2000, "Keep the reason under 2,000 characters"),
});
export type AbandonInput = z.input<typeof abandonSchema>;
