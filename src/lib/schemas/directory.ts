// Zod schemas for the contacts and departments directory (task 3.3). Forms hold text, so
// subject areas are one comma-separated string in the form and a list once parsed. Ids use
// z.guid(): demo ids are not RFC 4122 variants.

import { z } from "zod";
import type {
  CustomFieldDef,
  CustomFieldValues,
} from "@/lib/custom-fields/types";
import { customFieldsSchema } from "@/lib/schemas/custom-fields";

export const DEPARTMENT_KINDS = [
  "department",
  "office",
  "student_organization",
  "external_organization",
  "other",
] as const;
export type DepartmentKind = (typeof DEPARTMENT_KINDS)[number];

export const DEPARTMENT_KIND_LABELS: Record<DepartmentKind, string> = {
  department: "Department",
  office: "Office",
  student_organization: "Student organization",
  external_organization: "External organization",
  other: "Other",
};

/** "a, b ,, A" -> ["a", "b"]: trimmed, blanks dropped, duplicates (any case) dropped. */
export function parseSubjectAreas(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,\n;]/)) {
    const value = part.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}

const optionalText = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${what} under ${max} characters`)
    .transform((v) => (v === "" ? null : v));

const optionalGuid = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.guid("Choose from the list").nullable());

const subjectAreas = z
  .string()
  .transform(parseSubjectAreas)
  .pipe(z.array(z.string().max(80, "Keep each subject area short")).max(30));

const email = z
  .string()
  .trim()
  .max(254)
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter an email like name@jhu.edu")
      .nullable(),
  );

const website = z
  .string()
  .trim()
  .max(2000)
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^https?:\/\/\S+$/i, "Start the address with http:// or https://")
      .nullable(),
  );

export function contactSchema(
  defs: CustomFieldDef[],
  initial: CustomFieldValues = {},
) {
  return z.object({
    fullName: z
      .string()
      .trim()
      .min(1, "Enter the contact's name")
      .max(160, "Keep the name under 160 characters"),
    title: optionalText(160, "the title"),
    departmentId: optionalGuid,
    email,
    phone: optionalText(80, "the phone number"),
    officeLocation: optionalText(200, "the location"),
    otherContactInfo: optionalText(1000, "this"),
    subjectAreas,
    notes: optionalText(20000, "notes"),
    customFields: customFieldsSchema(defs, { initial }).default({}),
  });
}
export type ContactInput = z.output<ReturnType<typeof contactSchema>>;

export function departmentSchema(
  defs: CustomFieldDef[],
  initial: CustomFieldValues = {},
) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, "Enter the name")
      .max(160, "Keep the name under 160 characters"),
    kind: z.enum(DEPARTMENT_KINDS),
    parentId: optionalGuid,
    description: optionalText(5000, "the description"),
    website,
    email,
    phone: optionalText(80, "the phone number"),
    location: optionalText(200, "the location"),
    subjectAreas,
    notes: optionalText(20000, "notes"),
    customFields: customFieldsSchema(defs, { initial }).default({}),
  });
}
export type DepartmentInput = z.output<ReturnType<typeof departmentSchema>>;

export const relationshipOwnerSchema = z
  .object({
    memberId: z.guid("Choose a member"),
    departmentId: z.guid().optional(),
    contactId: z.guid().optional(),
    roleLabel: z
      .string()
      .trim()
      .min(1, "Name the role, such as Student Services Liaison")
      .max(80, "Keep the role under 80 characters"),
  })
  .refine((v) => Boolean(v.departmentId) !== Boolean(v.contactId), {
    message: "Choose a contact or a department",
  });

export const endRelationshipOwnerSchema = z.object({ id: z.guid() });

/**
 * Validates form-shaped values with `schema` but passes them through unchanged, so a form
 * can check them and send the same text to the Server Action (which parses again).
 */
export function asFormValues<In>(schema: {
  safeParse(value: unknown): z.ZodSafeParseResult<unknown>;
}): z.ZodType<In, In> {
  return z.unknown().superRefine((value, ctx) => {
    const result = schema.safeParse(value);
    if (result.success) return;
    for (const issue of result.error.issues) {
      ctx.addIssue({
        code: "custom",
        message: issue.message,
        path: [...issue.path],
      });
    }
  }) as unknown as z.ZodType<In, In>;
}
