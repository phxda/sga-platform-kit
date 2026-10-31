// Zod schemas for notebook entries (task 6.3). Ids use z.guid(): demo ids are not RFC 4122
// variants. A personal entry is readable by its owner only, whatever the route; a shared one
// is also readable by Leadership (ARCHITECTURE.md 5, `notebook_entries`).

import { z } from "zod";

export const NOTEBOOK_VISIBILITIES = ["personal", "shared"] as const;
export type NotebookVisibility = (typeof NOTEBOOK_VISIBILITIES)[number];

/** The longest title the table allows (check on `notebook_entries.title`). */
export const NOTEBOOK_TITLE_MAX = 200;
/** A generous ceiling, so one autosave cannot send an unbounded body. */
export const NOTEBOOK_BODY_MAX = 50_000;

const fields = {
  title: z
    .string()
    .max(
      NOTEBOOK_TITLE_MAX,
      `Keep the title under ${NOTEBOOK_TITLE_MAX + 1} characters`,
    )
    .transform((v) => (v.trim() === "" ? null : v)),
  body: z.string().max(NOTEBOOK_BODY_MAX, "That note is too long to save"),
};

/** Autosave: no `id` creates the entry (in the tab it was written in), an `id` updates it. */
export const saveNotebookEntrySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("create"),
    visibility: z.enum(NOTEBOOK_VISIBILITIES),
    ...fields,
  }),
  z.object({ mode: z.literal("update"), id: z.guid(), ...fields }),
]);
export type SaveNotebookEntryInput = z.input<typeof saveNotebookEntrySchema>;

export const deleteNotebookEntrySchema = z.object({ id: z.guid() });
