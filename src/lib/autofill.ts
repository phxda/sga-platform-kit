// Screenshot and PDF autofill for the communication form (task 9.1). Shared by the server
// code and the form: file rules, the shape of what the model returns, and the suggestions
// handed to the form. Nothing here talks to the AI service.

import { z } from "zod";

export const AUTOFILL_MODEL = "claude-haiku-5-5";

export const AUTOFILL_FILE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;
export type AutofillFileType = (typeof AUTOFILL_FILE_TYPES)[number];

export const AUTOFILL_MAX_BYTES = 10 * 1024 * 1024;
export const AUTOFILL_ACCEPT = AUTOFILL_FILE_TYPES.join(",");

/** What the model is asked to return (also sent as the JSON schema of the response). */
export const extractionSchema = z.object({
  senderName: z.string(),
  senderOrganization: z.string(),
  channel: z.enum(["email", "meeting", "call", "other"]),
  date: z.string(),
  time: z.string(),
  subject: z.string(),
  summary: z.string(),
});
export type Extraction = z.infer<typeof extractionSchema>;

export const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  properties: {
    senderName: {
      type: "string",
      description:
        "Full name of the other person in the communication, or an empty string if not shown.",
    },
    senderOrganization: {
      type: "string",
      description:
        "Their department, office or organization, or an empty string.",
    },
    channel: {
      type: "string",
      enum: ["email", "meeting", "call", "other"],
      description: "How the communication happened.",
    },
    date: {
      type: "string",
      description:
        "Date it happened as YYYY-MM-DD, or an empty string if not shown.",
    },
    time: {
      type: "string",
      description: "Time it happened as 24-hour HH:MM, or an empty string.",
    },
    subject: {
      type: "string",
      description:
        "A short subject and purpose, under 200 characters. Use the email subject line if there is one.",
    },
    summary: {
      type: "string",
      description:
        "Two to five sentences saying what was asked, answered or promised, including any dates or commitments.",
    },
  },
  required: [
    "senderName",
    "senderOrganization",
    "channel",
    "date",
    "time",
    "subject",
    "summary",
  ],
  additionalProperties: false,
} as const;

/** Form fields the upload may fill. Empty strings mean "leave as is". */
export type AutofillSuggestion = {
  contactId: string;
  /** Who the document names, shown when no contact matched. */
  contactHint: string;
  channelId: string;
  subject: string;
  summary: string;
  occurredOn: string;
  occurredTime: string;
};

export const AUTOFILL_UNAVAILABLE =
  "Autofill is turned off. A Leadership member can turn it on in Settings.";
export const AUTOFILL_LIMIT_MESSAGE =
  "This month's autofill limit has been reached. Fill the form in by hand, or ask Leadership to raise the limit in Settings.";
export const AUTOFILL_FAILED_MESSAGE =
  "Autofill couldn't read that file. Nothing was changed; fill the form in by hand.";
