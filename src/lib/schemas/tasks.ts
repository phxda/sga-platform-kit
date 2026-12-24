// Zod schemas for tasks and follow-ups (task 3.5). Ids use z.guid(): demo ids are not RFC 4122 variants.

import { z } from "zod";

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a due date");

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Describe the next action").max(200),
  details: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => v || null),
  ownerId: z.guid("Choose who is responsible"),
  dueDate: isoDay,
  initiativeId: z.guid().nullish(),
  communicationId: z.guid().nullish(),
  contactId: z.guid().nullish(),
  departmentId: z.guid().nullish(),
});
export type CreateTaskInput = z.input<typeof createTaskSchema>;

/** The record a next action belongs to; empty for a standalone task. */
export type TaskLink = {
  initiativeId?: string;
  communicationId?: string;
  contactId?: string;
  departmentId?: string;
};

export const setTaskStatusSchema = z.object({
  id: z.guid(),
  status: z.enum(["open", "done", "cancelled"]),
});

export const setTaskDueDateSchema = z.object({
  id: z.guid(),
  dueDate: isoDay,
});
