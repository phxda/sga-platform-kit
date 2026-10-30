import { describe, expect, it } from "vitest";
import {
  asFormValues,
  contactSchema,
  departmentSchema,
  parseSubjectAreas,
  relationshipOwnerSchema,
} from "./directory";

const GUID = "21af38fa-ae0f-f9c6-b38b-72ba34efc0b8"; // not RFC 4122: z.guid() accepts it

describe("parseSubjectAreas", () => {
  it("trims, drops blanks and duplicates", () => {
    expect(parseSubjectAreas(" dining, Housing ,, dining;\nsafety ")).toEqual([
      "dining",
      "Housing",
      "safety",
    ]);
    expect(parseSubjectAreas("")).toEqual([]);
  });
});

const blank = {
  fullName: "Dana Dean",
  title: "",
  departmentId: "",
  email: "",
  phone: "",
  officeLocation: "",
  otherContactInfo: "",
  subjectAreas: "",
  notes: "",
  customFields: {},
};

describe("contactSchema", () => {
  const schema = contactSchema([]);

  it("needs only a name; empty text becomes null", () => {
    const parsed = schema.parse(blank);
    expect(parsed).toMatchObject({
      fullName: "Dana Dean",
      title: null,
      departmentId: null,
      email: null,
      subjectAreas: [],
    });
  });

  it("rejects a missing name and a bad email", () => {
    const result = schema.safeParse({ ...blank, fullName: " ", email: "nope" });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path[0]);
    expect(paths).toContain("fullName");
    expect(paths).toContain("email");
  });

  it("accepts demo ids that are not RFC 4122", () => {
    expect(schema.parse({ ...blank, departmentId: GUID }).departmentId).toBe(
      GUID,
    );
  });
});

describe("departmentSchema", () => {
  it("checks kind and website", () => {
    const base = {
      name: "Office of the Dean",
      kind: "office",
      parentId: "",
      description: "",
      website: "",
      email: "",
      phone: "",
      location: "",
      subjectAreas: "housing",
      notes: "",
      customFields: {},
    };
    const schema = departmentSchema([]);
    expect(schema.parse(base).subjectAreas).toEqual(["housing"]);
    expect(schema.safeParse({ ...base, kind: "club" }).success).toBe(false);
    expect(schema.safeParse({ ...base, website: "jhu.edu" }).success).toBe(
      false,
    );
  });
});

describe("relationshipOwnerSchema", () => {
  it("needs exactly one of contact or department, and a role", () => {
    const base = { memberId: GUID, roleLabel: "Student Services Liaison" };
    expect(relationshipOwnerSchema.safeParse({ ...base }).success).toBe(false);
    expect(
      relationshipOwnerSchema.safeParse({ ...base, contactId: GUID }).success,
    ).toBe(true);
    expect(
      relationshipOwnerSchema.safeParse({
        ...base,
        contactId: GUID,
        departmentId: GUID,
      }).success,
    ).toBe(false);
    expect(
      relationshipOwnerSchema.safeParse({
        memberId: GUID,
        departmentId: GUID,
        roleLabel: " ",
      }).success,
    ).toBe(false);
  });
});

describe("asFormValues", () => {
  it("validates but passes the form's own text through", () => {
    const wrapped = asFormValues<typeof blank>(contactSchema([]));
    const values = { ...blank, subjectAreas: "a, b" };
    expect(wrapped.parse(values)).toEqual(values);
    const bad = wrapped.safeParse({ ...blank, fullName: "" });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues[0].path).toEqual(["fullName"]);
  });
});
