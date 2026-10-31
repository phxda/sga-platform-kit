// Related-record suggestions while logging a communication (task 3.13): the input the log
// form sends and the shape public.related_suggestions returns. z.guid(): demo ids are not
// RFC 4122 variants.

import { z } from "zod";
import { STATUS_KINDS } from "@/lib/status-kinds";

export const suggestionRequestSchema = z.object({
  subject: z.string().max(400).default(""),
  summary: z.string().max(4000).default(""),
  contactId: z.guid().optional(),
  departmentId: z.guid().optional(),
});

const suggestionBase = {
  id: z.guid(),
  ref: z.string(),
  title: z.string(),
  statusLabel: z.string(),
};

export const relatedSuggestionsSchema = z.object({
  initiatives: z.array(
    z.object({
      ...suggestionBase,
      statusKind: z.enum(STATUS_KINDS),
      /** "similar": the text matches; "linked": open and tied to the chosen contact or department. */
      reason: z.enum(["similar", "linked"]),
      also: z.literal("linked").nullish(),
    }),
  ),
  communications: z.array(
    z.object({
      ...suggestionBase,
      /** A communication status kind, not an initiative one. */
      statusKind: z.enum([
        "awaiting_response",
        "responded",
        "follow_up",
        "closed",
      ]),
      reason: z.literal("similar"),
      occurredAt: z.string(),
    }),
  ),
});

export type RelatedSuggestions = z.infer<typeof relatedSuggestionsSchema>;
export type SuggestionRequest = z.input<typeof suggestionRequestSchema>;
