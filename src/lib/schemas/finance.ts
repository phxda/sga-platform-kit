// Zod schemas for finance requests (task 11.2). Ids use z.guid(): demo ids are not RFC 4122
// variants. Amounts arrive as dollar text from forms and leave as integer cents.

import { z } from "zod";
import { parseDollarsToCents } from "@/lib/money";

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date");

const blankToNull = (v: string | null | undefined) => {
  const t = v?.trim();
  return t ? t : null;
};

/** Dollar text ("1,250.50") or a number of dollars -> cents. */
const dollars = (label: string) =>
  z.union([z.string(), z.number()]).transform((v, ctx) => {
    const cents = parseDollarsToCents(typeof v === "number" ? String(v) : v);
    if (cents === null) {
      ctx.addIssue({
        code: "custom",
        message: `Enter ${label} as a dollar amount, like 1,250.50`,
      });
      return z.NEVER;
    }
    return cents;
  });

const optionalText = (max: number) =>
  z.string().trim().max(max).nullish().transform(blankToNull);

const email = z
  .string()
  .trim()
  .max(254, "That email address is too long")
  .regex(/^[^@\s]+@[^@\s]+$/, "Enter a valid email address")
  .nullish()
  .or(z.literal(""))
  .transform(blankToNull);

const title = z.string().trim().min(1, "Give the request a title").max(200);
const description = z.string().trim().min(1, "Describe the request");
const poInvoice = z
  .string()
  .trim()
  .max(100, "Keep the PO or invoice number under 100 characters")
  .nullish()
  .transform(blankToNull);

export const createFinanceRequestSchema = z.object({
  title,
  description,
  requestedAmount: dollars("the requested amount"),
  poInvoiceNumber: poInvoice,
  dueDate: isoDay.nullish().or(z.literal("")).transform(blankToNull),
  sgaContactMemberId: z
    .guid()
    .nullish()
    .or(z.literal(""))
    .transform(blankToNull),
  rsoName: optionalText(200),
  rsoEmail: email,
  /** Defaults to the status marked as the default in Settings. */
  statusId: z.guid().nullish().or(z.literal("")).transform(blankToNull),
});
export type CreateFinanceRequestInput = z.input<
  typeof createFinanceRequestSchema
>;

/** Only the fields that are present are changed; null (or blank) clears an optional field. */
export const editFinanceRequestSchema = z.object({
  id: z.guid(),
  title: title.optional(),
  description: description.optional(),
  requestedAmount: dollars("the requested amount").optional(),
  approvedAmount: dollars("the approved amount")
    .nullish()
    .or(z.literal(""))
    .transform((v) => (v === "" ? null : v))
    .optional(),
  poInvoiceNumber: poInvoice.optional(),
  dueDate: isoDay.nullish().or(z.literal("")).transform(blankToNull).optional(),
  sgaContactMemberId: z
    .guid()
    .nullish()
    .or(z.literal(""))
    .transform(blankToNull)
    .optional(),
  rsoName: optionalText(200).optional(),
  rsoEmail: email.optional(),
  outcomeNote: optionalText(4000).optional(),
});

/** One dated entry in the actions log; a status moves the request in the same statement. */
export const addFinanceActionSchema = z.object({
  financeRequestId: z.guid(),
  note: z.string().trim().min(1, "Say what happened").max(4000),
  occurredOn: isoDay.nullish().transform((v) => v ?? null),
  statusId: z
    .guid()
    .nullish()
    .transform((v) => v ?? null),
  /** Closing needs an outcome note; if none is given the action's own note is used. */
  outcomeNote: optionalText(4000),
  /** Recorded alongside an approval or payment. */
  approvedAmount: dollars("the approved amount")
    .nullish()
    .or(z.literal(""))
    .transform((v) => (v === "" ? undefined : v)),
});

export const changeFinanceStatusSchema = addFinanceActionSchema.extend({
  statusId: z.guid("Choose a status"),
});

export const archiveFinanceRequestSchema = z.object({
  id: z.guid(),
  archived: z.boolean(),
});

export const attachFinanceFileSchema = z.object({
  documentId: z.guid(),
  fileName: z.string().trim().min(1).max(255),
  title: z.string().trim().min(1, "Give the document a title").max(200),
  financeRequestId: z.guid(),
});

export const attachFinanceLinkSchema = z.object({
  title: z.string().trim().min(1, "Give the document a title").max(200),
  url: z
    .string()
    .trim()
    .max(2000)
    .regex(/^https?:\/\/\S+$/i, "Start the address with http:// or https://"),
  financeRequestId: z.guid(),
});

/** Detach removes the document from the request; the document is archived, never deleted. */
export const detachFinanceDocumentSchema = z.object({
  linkId: z.guid(),
  financeRequestId: z.guid(),
});

/** The records a finance request can be linked to (documents have their own panel). */
export const FINANCE_LINK_TYPES = [
  "initiative",
  "communication",
  "decision",
  "contact",
  "department",
] as const;

export const linkFinanceRecordSchema = z.object({
  financeRequestId: z.guid(),
  // "document" puts back one that was just removed (Undo).
  to: z.object({
    type: z.enum([...FINANCE_LINK_TYPES, "document"]),
    id: z.guid(),
  }),
});

export const unlinkFinanceRecordSchema = z.object({
  linkId: z.guid(),
  financeRequestId: z.guid(),
});

export const FINANCE_PAGE_SIZE = 25;

/** List filters, as the Finance tab reads them from the address. */
export const financeListQuerySchema = z.object({
  q: z.string().trim().max(80).default(""),
  statusIds: z.array(z.guid()).default([]),
  contactId: z
    .guid()
    .nullish()
    .transform((v) => v ?? null),
  rso: z.string().trim().max(200).default(""),
  overdue: z.boolean().default(false),
  /** Dollar text, as typed. Bounds apply to the requested amount. */
  minAmount: dollars("the minimum amount")
    .nullish()
    .transform((v) => v ?? null),
  maxAmount: dollars("the maximum amount")
    .nullish()
    .transform((v) => v ?? null),
  includeArchived: z.boolean().default(false),
  page: z.number().int().min(1).default(1),
});
export type FinanceListQuery = z.output<typeof financeListQuerySchema>;

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

/** Reads the address's search params leniently: a bad value is dropped, never an error. */
export function parseFinanceListParams(
  sp: Record<string, string | string[] | undefined>,
): FinanceListQuery {
  const list = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v : (v ?? "").split(","))
      .map((s) => s.trim())
      .filter(Boolean);
  const raw = {
    q: first(sp.q) ?? "",
    statusIds: list(sp.status),
    contactId: first(sp.contact) || null,
    rso: first(sp.rso) ?? "",
    overdue: first(sp.overdue) === "1",
    minAmount: first(sp.min) || null,
    maxAmount: first(sp.max) || null,
    includeArchived: first(sp.archived) === "1",
    page: Number(first(sp.page) ?? 1) || 1,
  };
  const parsed = financeListQuerySchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  // Drop whichever fields were bad and keep the rest.
  const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
  const cleaned = Object.fromEntries(
    Object.entries(raw).filter(([k]) => !bad.has(k)),
  );
  return financeListQuerySchema.parse(cleaned);
}
