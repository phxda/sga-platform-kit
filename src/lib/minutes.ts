// Meeting minutes to suggested action items (task 12.1). Shared by the server code and, from
// task 12.2, the upload screen: file rules, the shape of what the model returns, messages.
// Nothing here talks to the AI service.
//
// Privacy note for the upload screen (task 12.3): minutes are sent to the Anthropic API when
// they are processed. The text of pasted minutes, or the uploaded PDF or Word file, goes in
// the request; Anthropic's terms for the API apply to it.

import { z } from "zod";

/** Used when MINUTES_MODEL is not set. Long minutes need judgment, so not autofill's Haiku. */
export const MINUTES_DEFAULT_MODEL = "claude-sonnet-5-5";

export function minutesModel(
  env: Record<string, string | undefined> = process.env,
) {
  return env.MINUTES_MODEL?.trim() || MINUTES_DEFAULT_MODEL;
}

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const MINUTES_FILE_TYPES = [
  "application/pdf",
  DOCX_MIME,
  "text/plain",
] as const;
export type MinutesFileType = (typeof MINUTES_FILE_TYPES)[number];

/** Base64 grows a file by a third and the request limit is 32 MB, so keep a margin. */
export const MINUTES_MAX_BYTES = 20 * 1024 * 1024;
/** Pasted or extracted text longer than this is refused rather than cut short. */
export const MINUTES_MAX_CHARS = 200_000;
/** More items than this from one meeting means the model has gone wrong. */
export const MINUTES_MAX_ITEMS = 50;

/** One proposed task or initiative as the model reports it. Unknown keys are dropped. */
export const minutesItemSchema = z.object({
  kind: z.enum(["task", "initiative"]),
  title: z.string(),
  description: z.string(),
  ownerName: z.string(),
  dueDate: z.string(),
  committee: z.string(),
  sourceExcerpt: z.string(),
});
export type MinutesItem = z.infer<typeof minutesItemSchema>;

export const minutesExtractionSchema = z.object({
  items: z.array(minutesItemSchema).max(MINUTES_MAX_ITEMS),
});
export type MinutesExtraction = z.infer<typeof minutesExtractionSchema>;

/** Sent as the JSON schema of the response (the Zod schema above checks it again). */
export const MINUTES_JSON_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      description:
        "Action items found in the minutes, in the order they appear. Empty if there are none.",
      items: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["task", "initiative"],
            description:
              "task: one person doing one concrete thing by a date. initiative: a larger project or goal that needs several people or steps.",
          },
          title: {
            type: "string",
            description: "Short imperative title, under 120 characters.",
          },
          description: {
            type: "string",
            description:
              "One to three sentences: what is to be done and why, using only what the minutes say.",
          },
          ownerName: {
            type: "string",
            description:
              "Full name of the person the minutes assign it to, or an empty string if no one is named.",
          },
          dueDate: {
            type: "string",
            description:
              "Deadline as YYYY-MM-DD if the minutes state or clearly imply one, else an empty string.",
          },
          committee: {
            type: "string",
            description:
              "Name of another committee the item belongs to, only when the minutes say so; otherwise an empty string.",
          },
          sourceExcerpt: {
            type: "string",
            description:
              "The sentence or two from the minutes the item comes from, copied word for word and under 300 characters.",
          },
        },
        required: [
          "kind",
          "title",
          "description",
          "ownerName",
          "dueDate",
          "committee",
          "sourceExcerpt",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

/** What gets stored for one suggestion (the row shape of `minutes_suggestions`). */
export type MinutesSuggestionDraft = {
  kind: "task" | "initiative";
  title: string;
  description: string;
  proposed_owner_member_id: string;
  proposed_owner_text: string;
  proposed_due_date: string;
  committee_id: string;
  source_excerpt: string;
};

export const MINUTES_UNAVAILABLE =
  "Minutes processing is turned off. A Leadership member can turn it on in Settings.";
export const MINUTES_LIMIT_MESSAGE =
  "This month's AI usage limit has been reached. Leadership can raise the limit in Settings. Nothing was saved.";
export const MINUTES_FAILED_MESSAGE =
  "The minutes couldn't be read. Nothing was saved; try again, or ask for the action items to be added by hand.";
export const MINUTES_SAVE_FAILED_MESSAGE =
  "The minutes were read but couldn't be saved. Nothing was saved; try again.";
export const MINUTES_UNSUPPORTED_MESSAGE =
  "Use a PDF, a Word (.docx) file or pasted text. Older .doc files: save as .docx or PDF first.";
export const MINUTES_TOO_BIG_MESSAGE = `Keep the file under ${MINUTES_MAX_BYTES / 1024 / 1024} MB and the text under ${MINUTES_MAX_CHARS.toLocaleString("en-US")} characters.`;

// ---------------------------------------------------------------------------------------
// The review screen (task 12.2)
// ---------------------------------------------------------------------------------------

/** Shown on the upload screen: what happens to the minutes when they are processed. */
export const MINUTES_PRIVACY_NOTE =
  "When you continue, the minutes (the pasted text, or the PDF or Word file) are sent to the Anthropic API to find the action items. Nothing is created until you review and accept each item. Leave out anything that shouldn't leave SGA.";

export type MinutesSuggestionStatus = "pending" | "accepted" | "rejected";

/** A record an earlier-accepted item became, or one that looks like a pending item. */
export type MinutesRecordRef = {
  type: "initiative" | "task";
  ref: string;
  title: string;
};

export type MinutesSuggestionView = {
  id: string;
  kind: "task" | "initiative";
  title: string;
  description: string;
  /** Matched to a member (id), else the name as written in the minutes. */
  ownerMemberId: string | null;
  ownerText: string | null;
  dueDate: string | null;
  committeeId: string | null;
  committeeName: string | null;
  sourceExcerpt: string;
  status: MinutesSuggestionStatus;
  /** Set once accepted. Null when the record is gone or this reader may not see it. */
  created: MinutesRecordRef | null;
  decidedByName: string | null;
  /** Open initiatives and tasks with a close title (pending items only). */
  duplicates: (MinutesRecordRef & { statusLabel: string })[];
};

/** `text` (pasted) or `file` (an uploaded PDF, Word file or text file). */
export type MinutesReviewData = {
  id: string;
  title: string;
  meetingDate: string;
  status: "needs_review" | "reviewed";
  committeeId: string;
  committeeName: string;
  uploadedByName: string | null;
  createdAt: string;
  source:
    { kind: "text" } | { kind: "file"; fileName: string; url: string | null };
  suggestions: MinutesSuggestionView[];
};

/** The category named for the committee, else "Other"; blank when neither exists. */
export function defaultCategoryId(
  categories: readonly {
    id: string;
    label: string;
    committeeId?: string | null;
  }[],
  committeeId: string,
): string {
  return (
    categories.find((c) => c.committeeId === committeeId)?.id ??
    categories.find((c) => c.label.toLowerCase() === "other")?.id ??
    ""
  );
}

/** The sentence added to a record made from minutes, so its page says where it came from. */
export function minutesSourceLine(minutes: {
  committeeName: string;
  meetingDate: string;
}): string {
  return `From the ${minutes.committeeName} minutes of ${minutes.meetingDate}.`;
}
