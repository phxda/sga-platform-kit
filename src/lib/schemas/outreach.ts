// The "Before you reach out" brief (task 3.12): the shape public.outreach_brief returns, and
// the input that asks for one. Ids use z.guid(): demo ids are not RFC 4122 variants.

import { z } from "zod";
import { STATUS_KINDS } from "@/lib/status-kinds";

export const outreachTargetSchema = z
  .object({
    contactId: z.guid().optional(),
    departmentId: z.guid().optional(),
  })
  .refine(
    (v) => (v.contactId === undefined) !== (v.departmentId === undefined),
    {
      message: "Choose a contact or a department.",
    },
  );

export type OutreachTarget =
  | { contactId: string; departmentId?: undefined }
  | { departmentId: string; contactId?: undefined };

const optionalString = z.string().nullable();

export const outreachBriefSchema = z.object({
  subject: z.object({
    kind: z.enum(["contact", "department"]),
    id: z.guid(),
    ref: z.string(),
    name: z.string(),
    title: optionalString,
    departmentName: optionalString,
  }),
  communicationCount: z.number(),
  lastInteractionAt: optionalString,
  /** SGA members who took part, most recent first, with relationship and position labels. */
  members: z.array(
    z.object({
      memberId: z.guid(),
      name: z.string(),
      communicationCount: z.number(),
      lastAt: z.string(),
      roles: z.array(z.string()),
    }),
  ),
  topics: z.array(
    z.object({
      ref: z.string(),
      subject: z.string(),
      occurredAt: z.string(),
      count: z.number(),
    }),
  ),
  initiatives: z.array(
    z.object({
      id: z.guid(),
      ref: z.string(),
      title: z.string(),
      statusLabel: z.string(),
      statusKind: z.enum(STATUS_KINDS),
    }),
  ),
  initiativeTotal: z.number(),
  latestResponse: z
    .object({
      summary: z.string(),
      receivedAt: z.string(),
      responder: optionalString,
      communicationRef: z.string(),
      subject: z.string(),
    })
    .nullable(),
  commitments: z.array(
    z.object({
      id: z.guid(),
      party: z.enum(["sga", "external"]),
      description: z.string(),
      dueDate: optionalString,
      overdue: z.boolean(),
      communicationRef: z.string(),
    }),
  ),
  commitmentTotal: z.number(),
  owners: z.array(
    z.object({
      id: z.guid(),
      memberId: z.guid(),
      name: z.string(),
      roleLabel: z.string(),
      assignedAt: z.string(),
      inherited: z.boolean(),
    }),
  ),
});

export type OutreachBrief = z.infer<typeof outreachBriefSchema>;
