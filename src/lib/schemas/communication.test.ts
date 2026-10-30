import { describe, expect, it } from "vitest";
import {
  communicationFieldSchema,
  communicationSchema,
  responseSchema,
} from "./communication";

const G = (n: number) =>
  `21af38fa-ae0f-f9c6-b38b-72ba34efc0${String(n).padStart(2, "0")}`;
const statuses = [
  { id: G(1), kind: "awaiting_response" as const },
  { id: G(2), kind: "closed" as const },
];

const base = {
  contactId: G(10),
  channelId: G(11),
  subject: "Reading room hours",
  summary: "Asked about extending them.",
  statusId: G(1),
  occurredOn: "",
  occurredTime: "",
  responsibleMemberId: "",
  participants: [],
  questionsRaised: "",
  sourceUrl: "",
  commitments: [],
  nextAction: "",
  followUpDate: "",
  links: [],
  outcome: "",
  closureNotes: "",
  customFields: {},
};

const schema = communicationSchema({ defs: [], statuses });

describe("communicationSchema", () => {
  it("accepts the five-field quick log and leaves the rest empty", () => {
    const parsed = schema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.occurredOn).toBeNull();
      expect(parsed.data.responsibleMemberId).toBeNull();
      expect(parsed.data.commitments).toEqual([]);
    }
  });

  it("names what is missing in plain words", () => {
    const parsed = schema.safeParse({
      ...base,
      contactId: "",
      subject: " ",
      summary: "",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const messages = Object.fromEntries(
        parsed.error.issues.map((i) => [i.path.join("."), i.message]),
      );
      expect(messages.contactId).toBe("Choose who you contacted");
      expect(messages.subject).toBe("Give it a subject");
      expect(messages.summary).toBe("Say what happened");
    }
  });

  it("closing needs an outcome and closure notes", () => {
    const closed = schema.safeParse({ ...base, statusId: G(2) });
    expect(closed.success).toBe(false);
    const ok = schema.safeParse({
      ...base,
      statusId: G(2),
      outcome: "Hours extended",
      closureNotes: "Confirmed by email.",
    });
    expect(ok.success).toBe(true);
  });

  it("a next action needs a follow-up deadline", () => {
    const parsed = schema.safeParse({ ...base, nextAction: "Call back" });
    expect(parsed.success).toBe(false);
    expect(
      schema.safeParse({
        ...base,
        nextAction: "Call back",
        followUpDate: "2026-11-06",
      }).success,
    ).toBe(true);
  });

  it("drops blank commitment rows but not a half-filled one", () => {
    const rows = [
      {
        party: "external",
        description: "Dean to reply",
        dueDate: "2026-11-09",
      },
      { party: "sga", description: "  ", dueDate: "" },
    ];
    const parsed = schema.safeParse({ ...base, commitments: rows });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.commitments).toHaveLength(1);
    const half = schema.safeParse({
      ...base,
      commitments: [{ party: "sga", description: "", dueDate: "2026-11-09" }],
    });
    expect(half.success).toBe(false);
  });

  it("rejects a time without a date, a bad link and duplicates participants", () => {
    expect(schema.safeParse({ ...base, occurredTime: "14:30" }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({ ...base, sourceUrl: "mail.jhu.edu" }).success,
    ).toBe(false);
    const parsed = schema.safeParse({ ...base, participants: [G(20), G(20)] });
    expect(parsed.success && parsed.data.participants).toEqual([G(20)]);
  });
});

describe("communicationFieldSchema", () => {
  const field = communicationFieldSchema({ statuses });
  it("closing in place needs the outcome and notes", () => {
    expect(
      field.safeParse({ id: G(30), field: "status", statusId: G(2) }).success,
    ).toBe(false);
    expect(
      field.safeParse({
        id: G(30),
        field: "status",
        statusId: G(2),
        outcome: "Done",
        closureNotes: "Notes",
      }).success,
    ).toBe(true);
    expect(
      field.safeParse({ id: G(30), field: "status", statusId: G(1) }).success,
    ).toBe(true);
  });
  it("a subject cannot be blank", () => {
    expect(
      field.safeParse({ id: G(30), field: "subject", value: " " }).success,
    ).toBe(false);
  });
});

describe("responseSchema", () => {
  it("needs a responder: a contact or a name", () => {
    const base = {
      communicationId: G(40),
      summary: "They agreed.",
      responderContactId: "",
      responderName: "",
      receivedOn: "",
      receivedTime: "",
    };
    expect(responseSchema.safeParse(base).success).toBe(false);
    expect(
      responseSchema.safeParse({ ...base, responderName: "The assistant" })
        .success,
    ).toBe(true);
    expect(
      responseSchema.safeParse({ ...base, responderContactId: G(41) }).success,
    ).toBe(true);
  });
});
