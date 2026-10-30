// Zod schemas for the initiative page (task 3.7): the "Post update" composer, editing one
// field in place, and blockers. Ids use z.guid() (demo ids are not RFC 4122 variants). The
// outcome rule (SG001) and the abandon rule (SG008) are mirrored so people see them before
// saving; the database stays the authority.

import { z } from "zod";
import { fromIso, isValidYmd } from "@/lib/date-input";
import { parseOwnerKey, type StatusOption } from "@/lib/schemas/initiative";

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

const day = (message: string) => z.string().trim().refine(isDay, message);

const optionalDay = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(day("Enter a valid date").nullable());

const owner = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const parsed = parseOwnerKey(value);
    if (!parsed) {
      ctx.addIssue({ code: "custom", message: "Choose from the list" });
      return z.NEVER;
    }
    return parsed;
  });

type Kinds = { statuses: readonly StatusOption[]; currentStatusId: string };

/** Adds the outcome and abandon rules for a status change to `statusId`. */
function statusRules(
  value: {
    statusId: string;
    outcomeId: string | null;
    outcomeExplanation: string | null;
  },
  ctx: z.RefinementCtx,
  { statuses, currentStatusId }: Kinds,
) {
  const kind = statuses.find((s) => s.id === value.statusId)?.kind;
  if (!kind) {
    ctx.addIssue({
      code: "custom",
      path: ["statusId"],
      message: "Choose a status",
    });
    return;
  }
  if (value.statusId === currentStatusId) return;
  if (kind === "discontinued") {
    ctx.addIssue({
      code: "custom",
      path: ["statusId"],
      message: "Use Abandon to stop an initiative.",
    });
  }
  if (kind === "done") {
    if (!value.outcomeId)
      ctx.addIssue({
        code: "custom",
        path: ["outcomeId"],
        message: "Choose an outcome to complete it",
      });
    if (!value.outcomeExplanation)
      ctx.addIssue({
        code: "custom",
        path: ["outcomeExplanation"],
        message: "Explain the outcome to complete it",
      });
  }
}

// ---------------------------------------------------------------------------------------
// Post update
// ---------------------------------------------------------------------------------------

/**
 * The composer: one text box, a status (defaults to the current one) and an optional next
 * action. Flat strings so the form can keep a draft.
 */
export function progressUpdateSchema(kinds: Kinds) {
  return z
    .object({
      initiativeId: z.guid(),
      body: text(20000, "the update").min(1, "Write what changed"),
      statusId: z.guid("Choose a status"),
      outcomeId: optionalGuid,
      outcomeExplanation: optionalText(5000, "the explanation"),
      addNextAction: z.boolean().default(false),
      nextActionTitle: text(200, "the next action"),
      nextActionOwnerId: z.string().trim(),
      nextActionDueDate: z.string().trim(),
    })
    .superRefine((value, ctx) => {
      statusRules(value, ctx, kinds);
      if (!value.addNextAction) return;
      if (!value.nextActionTitle)
        ctx.addIssue({
          code: "custom",
          path: ["nextActionTitle"],
          message: "Say what needs doing next",
        });
      if (!z.guid().safeParse(value.nextActionOwnerId).success)
        ctx.addIssue({
          code: "custom",
          path: ["nextActionOwnerId"],
          message: "Choose who is responsible",
        });
      if (!isDay(value.nextActionDueDate))
        ctx.addIssue({
          code: "custom",
          path: ["nextActionDueDate"],
          message: "Choose a due date",
        });
    })
    .transform((value) => ({
      initiativeId: value.initiativeId,
      body: value.body,
      statusId: value.statusId,
      outcomeId: value.outcomeId,
      outcomeExplanation: value.outcomeExplanation,
      nextAction: value.addNextAction
        ? {
            title: value.nextActionTitle,
            ownerId: value.nextActionOwnerId,
            dueDate: value.nextActionDueDate,
          }
        : null,
    }));
}

export type ProgressUpdateForm = z.input<
  ReturnType<typeof progressUpdateSchema>
>;
export type ProgressUpdate = z.output<ReturnType<typeof progressUpdateSchema>>;

// ---------------------------------------------------------------------------------------
// One field, in place
// ---------------------------------------------------------------------------------------

const id = z.guid();

/** The prose fields people edit in place, by form name → column. */
export const PROSE_FIELDS = {
  description: "description",
  progressSummary: "progress_summary",
  notes: "notes",
  lessonsLearned: "lessons_learned",
  handoffNotes: "handoff_notes",
} as const;
export type ProseField = keyof typeof PROSE_FIELDS;

/**
 * Editing one thing on the page. Each variant changes exactly the columns it names, so an
 * edit never overwrites a field someone else changed meanwhile.
 */
export function initiativeFieldSchema(kinds: Kinds) {
  return z
    .discriminatedUnion("field", [
      z.object({
        id,
        field: z.literal("title"),
        value: text(200, "the title").min(1, "Give the initiative a title"),
      }),
      z.object({
        id,
        field: z.literal("description"),
        value: text(20000, "this").min(
          1,
          "Describe what it should achieve and how you will know",
        ),
      }),
      z.object({
        id,
        field: z.enum([
          "progressSummary",
          "notes",
          "lessonsLearned",
          "handoffNotes",
        ]),
        value: optionalText(20000, "this"),
      }),
      z.object({
        id,
        field: z.literal("targetDate"),
        value: day("Choose a target completion date"),
      }),
      z.object({ id, field: z.literal("startDate"), value: optionalDay }),
      z.object({
        id,
        field: z.literal("categoryId"),
        value: z.guid("Choose a category"),
      }),
      z.object({
        id,
        field: z.literal("originatingMemberId"),
        value: z.guid("Choose a member"),
      }),
      z.object({
        id,
        field: z.literal("status"),
        statusId: z.guid("Choose a status"),
        outcomeId: optionalGuid,
        outcomeExplanation: optionalText(5000, "the explanation"),
      }),
      z.object({
        id,
        field: z.literal("outcome"),
        outcomeId: optionalGuid,
        outcomeExplanation: optionalText(5000, "the explanation"),
      }),
      z.object({
        id,
        field: z.literal("owners"),
        lead: owner,
        coLeads: z.array(owner).default([]),
        supporters: z.array(owner).default([]),
      }),
    ])
    .superRefine((value, ctx) => {
      if (value.field === "status") statusRules(value, ctx, kinds);
      if (value.field === "outcome") {
        const kind = kinds.statuses.find(
          (s) => s.id === kinds.currentStatusId,
        )?.kind;
        const closed = kind === "done" || kind === "discontinued";
        if (closed && !value.outcomeId)
          ctx.addIssue({
            code: "custom",
            path: ["outcomeId"],
            message: "A closed initiative needs an outcome",
          });
        if (closed && !value.outcomeExplanation)
          ctx.addIssue({
            code: "custom",
            path: ["outcomeExplanation"],
            message: "A closed initiative needs an explanation",
          });
      }
    });
}

export type InitiativeFieldEdit = z.input<
  ReturnType<typeof initiativeFieldSchema>
>;

// ---------------------------------------------------------------------------------------
// Blockers and support needed
// ---------------------------------------------------------------------------------------

export const blockerSchema = z.object({
  initiativeId: z.guid(),
  description: text(5000, "the blocker").min(1, "Describe what is in the way"),
  supportNeeded: optionalText(5000, "the support needed"),
  needsLeadershipAttention: z.boolean().default(false),
});
export type BlockerInput = z.input<typeof blockerSchema>;

export const blockerUpdateSchema = z.object({
  id: z.guid(),
  description: text(5000, "the blocker")
    .min(1, "Describe what is in the way")
    .optional(),
  supportNeeded: optionalText(5000, "the support needed").optional(),
  needsLeadershipAttention: z.boolean().optional(),
  /** true resolves the blocker, false reopens it. */
  resolved: z.boolean().optional(),
  resolutionNote: optionalText(5000, "the note").optional(),
});
export type BlockerUpdate = z.input<typeof blockerUpdateSchema>;
