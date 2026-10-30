// Zod schemas for record links (task 3.4). Ids use z.guid(): demo ids are not RFC 4122 variants.

import { z } from "zod";
import { RECORD_TYPES } from "@/lib/record-types";

const end = z.object({ type: z.enum(RECORD_TYPES), id: z.guid() });

export const linkRecordsSchema = z
  .object({
    from: end,
    to: end,
    note: z
      .string()
      .trim()
      .max(500)
      .optional()
      .transform((v) => v || null),
  })
  .refine((v) => !(v.from.type === v.to.type && v.from.id === v.to.id), {
    message: "A record can't be linked to itself.",
    path: ["to"],
  });

export const unlinkRecordsSchema = z.object({ linkId: z.guid() });

export const searchRecordsSchema = z.object({
  q: z.string().max(200),
  types: z.array(z.enum(RECORD_TYPES)).max(RECORD_TYPES.length).default([]),
});
