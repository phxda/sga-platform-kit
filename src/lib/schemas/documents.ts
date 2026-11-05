// Zod schemas for documents and decisions (task 3.10). Ids use z.guid(): demo ids are not
// RFC 4122 variants.

import { z } from "zod";
import { RECORD_TYPES } from "@/lib/record-types";

const title = z
  .string()
  .trim()
  .min(1, "Give the document a title")
  .max(200, "Keep the title under 200 characters");

const target = z.object({
  type: z.enum([...RECORD_TYPES, "finance_request"]),
  id: z.guid(),
});

/** Step 1 of an upload: ask the server for an id and path, after it checks size and type. */
export const prepareUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().max(200),
  sizeBytes: z
    .number()
    .int()
    .min(1, "That file is empty")
    .max(50 * 1024 * 1024),
});

/** Step 2: the browser has uploaded the file; save the document and attach it. */
export const attachFileSchema = z.object({
  documentId: z.guid(),
  fileName: z.string().trim().min(1).max(255),
  title,
  to: target,
});

export const attachLinkSchema = z.object({
  title,
  url: z
    .string()
    .trim()
    .max(2000)
    .regex(/^https?:\/\/\S+$/i, "Start the address with http:// or https://"),
  to: target,
});

export const archiveDocumentSchema = z.object({
  id: z.guid(),
  archived: z.boolean(),
});

export const decisionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the decision a title")
    .max(200, "Keep the title under 200 characters"),
  decidedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date it was decided"),
  decidedBy: z
    .string()
    .trim()
    .min(1, "Say who decided, such as Senate vote, 18-3")
    .max(200, "Keep this under 200 characters"),
  description: z
    .string()
    .trim()
    .max(10000, "Keep the description under 10,000 characters")
    .transform((v) => (v === "" ? null : v)),
});
export type DecisionValues = z.input<typeof decisionSchema>;
