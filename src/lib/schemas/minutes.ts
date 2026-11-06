// Zod schema for processing minutes (task 12.1). Ids use z.guid(): demo ids are not RFC 4122
// variants.

import { z } from "zod";
import { MINUTES_MAX_CHARS } from "@/lib/minutes";

export const processMinutesSchema = z.object({
  committeeId: z.guid("Choose a committee"),
  meetingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the meeting date"),
  title: z
    .string()
    .trim()
    .min(1, "Give the minutes a title")
    .max(200, "Keep the title under 200 characters"),
  source: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("text"),
      text: z
        .string()
        .max(MINUTES_MAX_CHARS, "That text is too long to read in one go"),
    }),
    // The browser has already put the file in Storage (the documents upload steps).
    z.object({
      kind: z.literal("file"),
      documentId: z.guid(),
      fileName: z.string().trim().min(1).max(255),
    }),
  ]),
});
export type ProcessMinutesInput = z.infer<typeof processMinutesSchema>;
