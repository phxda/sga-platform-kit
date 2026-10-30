import { describe, expect, it } from "vitest";
import {
  abandonSchema,
  initiativeSchema,
  ownerKey,
  parseOwnerKey,
} from "@/lib/schemas/initiative";

// Demo ids are valid Postgres uuids but not RFC 4122 variants; the schema must accept them.
const id = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const PROPOSED = id(1);
const ACTIVE = id(2);
const DONE = id(3);
const ABANDONED = id(4);
const statuses = [
  { id: PROPOSED, kind: "proposed" as const },
  { id: ACTIVE, kind: "active" as const },
  { id: DONE, kind: "done" as const },
  { id: ABANDONED, kind: "discontinued" as const },
];

const valid = {
  title: "  Extend library hours ",
  description: "Open the library until 2am in finals week.",
  originatingMemberId: id(10),
  lead: `member:${id(10)}`,
  coLeads: [],
  supporters: [],
  targetDate: "2026-12-15",
  startDate: "",
  statusId: PROPOSED,
  categoryId: id(20),
  notes: "",
  outcomeId: "",
  outcomeExplanation: "",
  customFields: {},
};

const create = () => initiativeSchema({ mode: "create", defs: [], statuses });
const update = (currentStatusId = ACTIVE) =>
  initiativeSchema({ mode: "update", defs: [], statuses, currentStatusId });

function messages(result: {
  success: boolean;
  error?: { issues: { message: string }[] };
}) {
  return result.error?.issues.map((i) => i.message) ?? [];
}

describe("owner keys", () => {
  it("round-trips members and committees", () => {
    const owner = { kind: "committee" as const, id: id(7) };
    expect(parseOwnerKey(ownerKey(owner))).toEqual(owner);
    expect(parseOwnerKey("member:not-an-id")).toBeNull();
    expect(parseOwnerKey("")).toBeNull();
  });
});

describe("creating an initiative", () => {
  it("accepts the required fields and trims text", () => {
    const result = create().safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe("Extend library hours");
      expect(result.data.lead).toEqual({ kind: "member", id: id(10) });
      expect(result.data.startDate).toBeNull();
      expect(result.data.notes).toBeNull();
    }
  });

  it.each([
    ["title", { title: " " }, "Give the initiative a title"],
    ["description", { description: "" }, "Describe what it should achieve"],
    ["lead", { lead: "" }, "Choose who is leading this"],
    ["target date", { targetDate: "" }, "Choose a target completion date"],
    ["category", { categoryId: "" }, "Choose a category"],
  ])("needs a %s", (_name, patch, message) => {
    const result = create().safeParse({ ...valid, ...patch });
    expect(messages(result).join(" ")).toContain(message);
  });

  it("refuses an impossible date", () => {
    expect(
      create().safeParse({ ...valid, targetDate: "2026-02-31" }).success,
    ).toBe(false);
  });

  it("starts open: Completed and Abandoned are not choices at creation", () => {
    expect(create().safeParse({ ...valid, statusId: DONE }).success).toBe(
      false,
    );
    expect(create().safeParse({ ...valid, statusId: ABANDONED }).success).toBe(
      false,
    );
  });

  it("keeps a person to one row: the lead wins over a repeat as supporter", () => {
    const result = create().safeParse({
      ...valid,
      coLeads: [`member:${id(11)}`],
      supporters: [
        `member:${id(10)}`,
        `member:${id(11)}`,
        `committee:${id(30)}`,
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.coLeads).toEqual([{ kind: "member", id: id(11) }]);
      expect(result.data.supporters).toEqual([
        { kind: "committee", id: id(30) },
      ]);
    }
  });

  it("does not accept a target date before the start date", () => {
    const result = create().safeParse({ ...valid, startDate: "2027-01-01" });
    expect(messages(result)).toContain(
      "The target date can't be before the start date",
    );
  });
});

describe("editing an initiative", () => {
  it("asks for an outcome and an explanation when moving to Completed", () => {
    const result = update().safeParse({ ...valid, statusId: DONE });
    expect(messages(result)).toEqual([
      "Choose an outcome to complete it",
      "Explain the outcome to complete it",
    ]);
  });

  it("completes once both are given", () => {
    const result = update().safeParse({
      ...valid,
      statusId: DONE,
      outcomeId: id(40),
      outcomeExplanation: "Hours extended for finals.",
    });
    expect(result.success).toBe(true);
  });

  it("does not ask for an outcome while the initiative is open", () => {
    expect(update().safeParse({ ...valid, statusId: ACTIVE }).success).toBe(
      true,
    );
  });

  it("sends Abandoned through the abandon action, not the form", () => {
    const result = update().safeParse({ ...valid, statusId: ABANDONED });
    expect(messages(result)).toContain("Use Abandon to stop an initiative.");
  });

  it("lets an already abandoned initiative be saved with its status unchanged", () => {
    expect(
      update(ABANDONED).safeParse({ ...valid, statusId: ABANDONED }).success,
    ).toBe(true);
  });
});

describe("abandoning", () => {
  it("needs a reason and an outcome", () => {
    expect(
      abandonSchema.safeParse({ id: id(1), outcomeId: id(2), reason: "  " })
        .success,
    ).toBe(false);
    expect(
      abandonSchema.safeParse({
        id: id(1),
        outcomeId: "",
        reason: "Funding fell through",
      }).success,
    ).toBe(false);
    const ok = abandonSchema.safeParse({
      id: id(1),
      outcomeId: id(2),
      reason: " Funding fell through ",
    });
    expect(ok.success && ok.data.reason).toBe("Funding fell through");
  });
});
