// Zod schemas for the communications log (task 3.9). Forms hold text, so dates are
// "YYYY-MM-DD", times "HH:MM" and optional values are empty strings until parsed. Ids use
// z.guid(): demo ids are not RFC 4122 variants. The closure rule (SG002) is mirrored so
// people see it before saving; the database stays the authority.

import { z } from "zod";
import type { CommStatusKind } from "@/lib/communications";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { fromIso, isValidYmd } from "@/lib/date-input";
import { RECORD_TYPES } from "@/lib/record-types";
import { customFieldsSchema } from "@/lib/schemas/custom-fields";

const text = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${what} under ${max.toLocaleString("en-US")} characters`);

const optionalText = (max: number, what: string) =>
  text(max, what).transform((v) => (v === "" ? null : v));

const optionalGuid = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.guid("Choose from the list").nullable());

const isDay = (value: string) => {
  const ymd = fromIso(value);
  return ymd !== null && isValidYmd(ymd);
};

const optionalDay = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.string().refine(isDay, "Enter a valid date").nullable());

const optionalTime = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time like 2:30 PM")
      .nullable(),
  );

export const optionalUrl = z
  .string()
  .trim()
  .max(2000, "Keep the link under 2,000 characters")
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^https?:\/\/\S+$/i, "Start the link with http:// or https://")
      .nullable(),
  );

export type CommStatusOption = { id: string; kind: CommStatusKind };

export const subjectField = z
  .string()
  .trim()
  .min(1, "Give it a subject")
  .max(200, "Keep the subject under 200 characters");
export const summaryField = z
  .string()
  .trim()
  .min(1, "Say what happened")
  .max(20000, "Keep this under 20,000 characters");

const commitmentRow = z.object({
  party: z.enum(["sga", "external"]),
  description: text(2000, "the commitment"),
  dueDate: optionalDay,
});

/** Rows with no description and no date are blank rows left open in the form: dropped. */
const commitments = z
  .array(commitmentRow)
  .max(50)
  .superRefine((rows, ctx) => {
    rows.forEach((row, i) => {
      if (!row.description && row.dueDate)
        ctx.addIssue({
          code: "custom",
          path: [i, "description"],
          message: "Say what was promised",
        });
    });
  })
  .transform((rows) => rows.filter((r) => r.description));

export type CommunicationSchemaOptions = {
  defs: CustomFieldDef[];
  /** Every communication status with its kind. */
  statuses: readonly CommStatusOption[];
};

/**
 * The quick log and its details. The five fields of the quick form come first (contact,
 * channel, subject, summary, status); everything else is optional. Closing needs an
 * outcome and closure notes; a next action needs a follow-up deadline.
 */
export function communicationSchema({
  defs,
  statuses,
}: CommunicationSchemaOptions) {
  return z
    .object({
      contactId: z.guid("Choose who you contacted"),
      channelId: z.guid("Choose a channel"),
      subject: subjectField,
      summary: summaryField,
      statusId: z.guid("Choose a status"),
      occurredOn: optionalDay,
      occurredTime: optionalTime,
      responsibleMemberId: optionalGuid,
      participants: z.array(z.guid()).max(50).default([]),
      questionsRaised: optionalText(5000, "this"),
      sourceUrl: optionalUrl,
      commitments: commitments.default([]),
      nextAction: optionalText(200, "the next action"),
      followUpDate: optionalDay,
      links: z
        .array(z.object({ type: z.enum(RECORD_TYPES), id: z.guid() }))
        .max(50)
        .default([]),
      outcome: optionalText(2000, "the outcome"),
      closureNotes: optionalText(5000, "the closure notes"),
      customFields: customFieldsSchema(defs).default({}),
    })
    .superRefine((value, ctx) => {
      const kind = statuses.find((s) => s.id === value.statusId)?.kind;
      if (!kind) {
        ctx.addIssue({
          code: "custom",
          path: ["statusId"],
          message: "Choose a status",
        });
        return;
      }
      if (kind === "closed") {
        if (!value.outcome)
          ctx.addIssue({
            code: "custom",
            path: ["outcome"],
            message: "Say what the outcome was to close it",
          });
        if (!value.closureNotes)
          ctx.addIssue({
            code: "custom",
            path: ["closureNotes"],
            message: "Add closure notes to close it",
          });
      }
      if (value.nextAction && !value.followUpDate)
        ctx.addIssue({
          code: "custom",
          path: ["followUpDate"],
          message: "Add a follow-up deadline for the next action",
        });
      if (value.occurredTime && !value.occurredOn)
        ctx.addIssue({
          code: "custom",
          path: ["occurredOn"],
          message: "Choose the date",
        });
    })
    .transform((value) => ({
      ...value,
      participants: [...new Set(value.participants)],
    }));
}
export type CommunicationInput = z.output<
  ReturnType<typeof communicationSchema>
>;

// ---------------------------------------------------------------------------------------
// The communication page: one field at a time, responses, commitments, participants
// ---------------------------------------------------------------------------------------

export const COMM_PROSE_FIELDS = ["summary", "questionsRaised"] as const;
export type CommProseField = (typeof COMM_PROSE_FIELDS)[number];

/** Edits one field (or one group: status with its closure notes) in place. */
export function communicationFieldSchema({
  statuses,
}: {
  statuses: readonly CommStatusOption[];
}) {
  const id = z.guid();
  return z.discriminatedUnion("field", [
    z.object({ id, field: z.literal("subject"), value: subjectField }),
    z.object({ id, field: z.literal("summary"), value: summaryField }),
    z.object({
      id,
      field: z.literal("questionsRaised"),
      value: optionalText(5000, "this"),
    }),
    z.object({ id, field: z.literal("sourceUrl"), value: optionalUrl }),
    z.object({
      id,
      field: z.literal("channelId"),
      value: z.guid("Choose a channel"),
    }),
    z.object({
      id,
      field: z.literal("contactId"),
      value: z.guid("Choose a contact"),
    }),
    z.object({ id, field: z.literal("departmentId"), value: optionalGuid }),
    z.object({
      id,
      field: z.literal("responsibleMemberId"),
      value: z.guid("Choose a member"),
    }),
    z.object({
      id,
      field: z.literal("occurredAt"),
      day: z.string().trim().refine(isDay, "Enter a valid date"),
      time: z
        .string()
        .trim()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time like 2:30 PM"),
    }),
    z
      .object({
        id,
        field: z.literal("status"),
        statusId: z.guid("Choose a status"),
        outcome: text(2000, "the outcome")
          .default("")
          .transform((v) => (v === "" ? null : v)),
        closureNotes: text(5000, "the closure notes")
          .default("")
          .transform((v) => (v === "" ? null : v)),
      })
      .superRefine((v, ctx) => {
        const kind = statuses.find((s) => s.id === v.statusId)?.kind;
        if (!kind) {
          ctx.addIssue({
            code: "custom",
            path: ["statusId"],
            message: "Choose a status",
          });
          return;
        }
        if (kind !== "closed") return;
        if (!v.outcome)
          ctx.addIssue({
            code: "custom",
            path: ["outcome"],
            message: "Say what the outcome was to close it",
          });
        if (!v.closureNotes)
          ctx.addIssue({
            code: "custom",
            path: ["closureNotes"],
            message: "Add closure notes to close it",
          });
      }),
    z.object({
      id,
      field: z.literal("closure"),
      outcome: text(2000, "the outcome").min(1, "Say what the outcome was"),
      closureNotes: text(5000, "the closure notes").min(1, "Add closure notes"),
    }),
  ]);
}
export type CommunicationFieldInput = z.input<
  ReturnType<typeof communicationFieldSchema>
>;

export const responseSchema = z
  .object({
    communicationId: z.guid(),
    summary: text(20000, "the response").min(1, "Write what was said"),
    responderContactId: optionalGuid,
    responderName: optionalText(160, "the name"),
    receivedOn: optionalDay,
    receivedTime: optionalTime,
    markResponded: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (!v.responderContactId && !v.responderName)
      ctx.addIssue({
        code: "custom",
        path: ["responderContactId"],
        message: "Say who responded",
      });
    if (v.receivedTime && !v.receivedOn)
      ctx.addIssue({
        code: "custom",
        path: ["receivedOn"],
        message: "Choose the date",
      });
  });
export type ResponseInput = z.input<typeof responseSchema>;

export const commitmentSchema = z.object({
  communicationId: z.guid(),
  party: z.enum(["sga", "external"]),
  description: text(2000, "the commitment").min(1, "Say what was promised"),
  dueDate: optionalDay,
});
export type CommitmentInput = z.input<typeof commitmentSchema>;

export const commitmentStatusSchema = z.object({
  id: z.guid(),
  status: z.enum(["open", "fulfilled", "dropped"]),
});

export const participantSchema = z.object({
  communicationId: z.guid(),
  memberId: z.guid("Choose a member"),
});
