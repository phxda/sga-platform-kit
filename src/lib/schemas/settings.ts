import { z } from "zod";
import { TIERS } from "@/lib/permissions";

// Zod schemas for the Settings Server Actions (task 8.1). Ids use z.guid() because the demo
// seed's ids are not RFC 4122 variants.

export const POSITION_GROUPS = [
  "executive",
  "senate_internal",
  "senate_external",
  "advisor",
] as const;
export const POSITION_GROUP_LABELS: Record<
  (typeof POSITION_GROUPS)[number],
  string
> = {
  executive: "Executive",
  senate_internal: "Senate (internal)",
  senate_external: "Senate (external)",
  advisor: "Advisor",
};

/** Settings > Reminders (D6). */
export const remindersSchema = z.object({
  overdueUpdateDays: z.coerce
    .number({ error: "Enter a number of days" })
    .int("Use whole days")
    .min(1, "At least 1 day")
    .max(365, "At most 365 days"),
  escalationDelayDays: z.coerce
    .number({ error: "Enter a number of days" })
    .int("Use whole days")
    .min(0, "0 or more days")
    .max(90, "At most 90 days"),
  positionIds: z.array(z.guid()).max(100),
});
export type RemindersInput = z.infer<typeof remindersSchema>;

/** Settings > Finance: days in one status before a request is reminded as stalled. */
export const financeSettingsSchema = z.object({
  stallDays: z.coerce
    .number({ error: "Enter a number of days" })
    .int("Use whole days")
    .min(1, "At least 1 day")
    .max(365, "At most 365 days"),
});
export type FinanceSettingsInput = z.infer<typeof financeSettingsSchema>;

/** Settings > Autofill (D11). A blank limit means "use the default from the environment". */
export const autofillSchema = z.object({
  enabled: z.boolean(),
  /** Minutes processing on or off while autofill stays on; left out means unchanged. */
  minutesEnabled: z.boolean().optional(),
  monthlyLimit: z
    .union([z.literal(""), z.null(), z.coerce.number()])
    .transform((v) => (v === "" || v === null ? null : v))
    .pipe(
      z
        .number({ error: "Enter a whole number" })
        .int("Use a whole number")
        .min(1, "At least 1")
        .max(1_000_000, "At most 1,000,000")
        .nullable(),
    ),
});
export type AutofillInput = z.infer<typeof autofillSchema>;

const nameSchema = z
  .string()
  .trim()
  .min(1, "Name the position")
  .max(120, "Keep it under 120 characters");

export const createPositionSchema = z.object({
  name: nameSchema,
  group: z.enum(POSITION_GROUPS),
  tier: z.enum(TIERS),
  requiresCommittee: z.boolean().default(false),
  requiresClassYear: z.boolean().default(false),
});

export const updatePositionSchema = z.object({
  id: z.guid(),
  name: nameSchema.optional(),
  tier: z.enum(TIERS).optional(),
  archived: z.boolean().optional(),
});

export const assignPositionSchema = z.object({
  memberId: z.guid(),
  positionId: z.guid(),
  committeeId: z.guid().optional(),
  classYear: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const endAssignmentSchema = z.object({ assignmentId: z.guid() });

export const reassignEntrySchema = z.object({
  list: z.enum([
    "initiative_statuses",
    "outcomes",
    "categories",
    "communication_channels",
    "communication_statuses",
    "finance_statuses",
  ]),
  id: z.guid(),
  targetId: z.guid(),
});

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
