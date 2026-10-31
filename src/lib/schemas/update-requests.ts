// Zod schema for requesting an update from an initiative's owners (task 5.3). Ids use
// z.guid(): demo ids are not RFC 4122 variants. The note is optional; blank means none.

import { z } from "zod";

export const requestUpdateSchema = z.object({
  initiativeId: z.guid("That initiative wasn't found."),
  message: z
    .string()
    .trim()
    .max(500, "Keep the note under 500 characters")
    .transform((v) => (v === "" ? null : v)),
});

export type RequestUpdateInput = z.input<typeof requestUpdateSchema>;
