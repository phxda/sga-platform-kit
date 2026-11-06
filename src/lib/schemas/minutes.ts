// Zod schema for processing minutes (task 12.1). Ids use z.guid(): demo ids are not RFC 4122
// variants.

import { z } from "zod";
import { MINUTES_MAX_CHARS, MINUTES_MAX_ITEMS } from "@/lib/minutes";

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

// What the review screen sends to accept items. Each item carries what the person settled on;
// the Server Action then runs the same schemas the normal task and initiative forms use.
export const acceptItemSchema = z.object({
  suggestionId: z.guid(),
  title: z.string().max(400),
  description: z.string().max(20000),
  /** A member id; blank when not chosen. Tasks need one; an initiative's lead may be a committee. */
  ownerId: z.string().max(100),
  /** A task's due date, or an initiative's target date (YYYY-MM-DD); blank when not chosen. */
  dueDate: z.string().max(20),
  /** An initiative's lead as "member:<id>" or "committee:<id>"; blank for a task. */
  lead: z.string().max(100),
  /** An initiative's category id; blank for a task. */
  categoryId: z.string().max(100),
});
export type AcceptItemInput = z.infer<typeof acceptItemSchema>;

export const acceptMinutesSchema = z.object({
  minutesId: z.guid(),
  items: z.array(acceptItemSchema).min(1).max(MINUTES_MAX_ITEMS),
});

export const rejectMinutesSchema = z.object({
  minutesId: z.guid(),
  ids: z.array(z.guid()).min(1).max(MINUTES_MAX_ITEMS),
});

// Removing a set of minutes (task 15.1): Leadership only, checked again in the database.
export const removeMinutesSchema = z.object({
  minutesId: z.guid(),
});
