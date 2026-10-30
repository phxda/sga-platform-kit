import { describe, expect, it } from "vitest";
import {
  agoText,
  daysBetween,
  statusChoices,
  untilText,
} from "./initiative-page";
import {
  progressUpdateSchema,
  initiativeFieldSchema,
} from "./schemas/initiative-page";
import type { StatusKind } from "./status-kinds";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const statuses: { id: string; label: string; kind: StatusKind }[] = [
  { id: ID(1), label: "Proposed", kind: "proposed" },
  { id: ID(2), label: "In Progress", kind: "active" },
  { id: ID(3), label: "Completed", kind: "done" },
  { id: ID(4), label: "Abandoned / Discontinued", kind: "discontinued" },
];

describe("dates on the page", () => {
  it("counts calendar days in Baltimore time", () => {
    expect(daysBetween("2026-10-26", "2026-10-30")).toBe(4);
    // 1 AM UTC on Oct 30 is still Oct 29 in Baltimore.
    expect(daysBetween("2026-10-30T01:00:00Z", "2026-10-30")).toBe(1);
    expect(agoText(0)).toBe("today");
    expect(agoText(1)).toBe("yesterday");
    expect(agoText(23)).toBe("23 days ago");
  });

  it("says how far off the target is", () => {
    expect(untilText("2026-12-11", "2026-10-30")).toBe("in 6 weeks");
    expect(untilText("2026-11-04", "2026-10-30")).toBe("in 5 days");
    expect(untilText("2026-10-30", "2026-10-30")).toBe("today");
    expect(untilText("2026-10-26", "2026-10-30")).toBe("4 days late");
  });
});

describe("statusChoices (D7)", () => {
  it("never offers a discontinued status: abandoning goes through Abandon", () => {
    expect(statusChoices(statuses, ID(2), true).map((s) => s.label)).toEqual([
      "Proposed",
      "In Progress",
      "Completed",
    ]);
  });

  it("lets only someone with abandon rights reopen an abandoned initiative", () => {
    expect(statusChoices(statuses, ID(4), false).map((s) => s.id)).toEqual([
      ID(4),
    ]);
    expect(statusChoices(statuses, ID(4), true)).toHaveLength(4);
  });
});

describe("progressUpdateSchema", () => {
  const schema = progressUpdateSchema({ statuses, currentStatusId: ID(2) });
  const base = {
    initiativeId: ID(9),
    body: "Met the library.",
    statusId: ID(2),
    outcomeId: "",
    outcomeExplanation: "",
    addNextAction: false,
    nextActionTitle: "",
    nextActionOwnerId: "",
    nextActionDueDate: "",
  };

  it("needs only the text for a routine update", () => {
    const parsed = schema.parse(base);
    expect(parsed).toMatchObject({
      body: "Met the library.",
      nextAction: null,
    });
    expect(schema.safeParse({ ...base, body: "  " }).success).toBe(false);
  });

  it("asks for an outcome and explanation when the update completes it", () => {
    const result = schema.safeParse({ ...base, statusId: ID(3) });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path.join("."))).toEqual([
      "outcomeId",
      "outcomeExplanation",
    ]);
    expect(
      schema.safeParse({
        ...base,
        statusId: ID(3),
        outcomeId: ID(8),
        outcomeExplanation: "Done.",
      }).success,
    ).toBe(true);
  });

  it("refuses to abandon through an update", () => {
    const result = schema.safeParse({ ...base, statusId: ID(4) });
    expect(result.error?.issues[0]?.message).toBe(
      "Use Abandon to stop an initiative.",
    );
  });

  it("requires a title, an owner and a date for a next action", () => {
    const result = schema.safeParse({ ...base, addNextAction: true });
    expect(result.error?.issues.map((i) => i.path.join("."))).toEqual([
      "nextActionTitle",
      "nextActionOwnerId",
      "nextActionDueDate",
    ]);
    expect(
      schema.parse({
        ...base,
        addNextAction: true,
        nextActionTitle: "Send the survey",
        nextActionOwnerId: ID(7),
        nextActionDueDate: "2026-11-06",
      }).nextAction,
    ).toEqual({
      title: "Send the survey",
      ownerId: ID(7),
      dueDate: "2026-11-06",
    });
  });
});

describe("initiativeFieldSchema", () => {
  const schema = initiativeFieldSchema({ statuses, currentStatusId: ID(3) });

  it("parses one field at a time", () => {
    expect(
      schema.parse({ id: ID(9), field: "notes", value: "  " }),
    ).toMatchObject({ field: "notes", value: null });
    expect(
      schema.safeParse({ id: ID(9), field: "title", value: "" }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ id: ID(9), field: "targetDate", value: "2026-02-30" })
        .success,
    ).toBe(false);
  });

  it("keeps a closed initiative's outcome required", () => {
    const result = schema.safeParse({
      id: ID(9),
      field: "outcome",
      outcomeId: "",
      outcomeExplanation: "",
    });
    expect(result.success).toBe(false);
  });

  it("reads owners as member and committee references", () => {
    const parsed = schema.parse({
      id: ID(9),
      field: "owners",
      lead: `member:${ID(1)}`,
      supporters: [`committee:${ID(2)}`],
    });
    expect(parsed).toMatchObject({
      lead: { kind: "member", id: ID(1) },
      supporters: [{ kind: "committee", id: ID(2) }],
    });
  });
});
