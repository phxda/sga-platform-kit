import { z } from "zod";

export const MAX_NAME_LENGTH = 120;

/** One position on an invitation. Chairs and vice chairs carry a committee, class senators a class year. */
export const invitedPositionSchema = z.object({
  positionId: z.uuid("Choose a position"),
  committeeId: z.uuid().optional(),
  classYear: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address")),
  fullName: z
    .string()
    .trim()
    .max(MAX_NAME_LENGTH)
    .optional()
    .transform((value) => value || undefined),
  positions: z
    .array(invitedPositionSchema)
    .min(1, "Choose at least one position"),
});
export type InviteMember = z.infer<typeof inviteMemberSchema>;

export const invitationIdSchema = z.object({ invitationId: z.uuid() });

export const memberStatusChangeSchema = z.object({
  memberId: z.uuid(),
  status: z.enum(["active", "deactivated"]),
});
