import { describe, expect, it } from "vitest";
import { inviteMemberSchema } from "./invitation";

const positionId = "0b0f8c5e-3f0a-4f6a-8f3e-1d3c5f9f2a10";

describe("inviteMemberSchema", () => {
  it("normalises the email and requires a position", () => {
    const ok = inviteMemberSchema.safeParse({
      email: "  Person@Example.EDU ",
      fullName: "",
      positions: [{ positionId }],
    });
    expect(ok.success && ok.data.email).toBe("person@example.edu");
    expect(ok.success && ok.data.fullName).toBeUndefined();

    const none = inviteMemberSchema.safeParse({
      email: "a@b.edu",
      positions: [],
    });
    expect(none.success).toBe(false);
  });

  it("accepts a class year typed as text and rejects nonsense", () => {
    const ok = inviteMemberSchema.safeParse({
      email: "a@b.edu",
      positions: [{ positionId, classYear: "2028" }],
    });
    expect(ok.success && ok.data.positions[0].classYear).toBe(2028);
    expect(
      inviteMemberSchema.safeParse({
        email: "a@b.edu",
        positions: [{ positionId, classYear: "1850" }],
      }).success,
    ).toBe(false);
    expect(
      inviteMemberSchema.safeParse({
        email: "nope",
        positions: [{ positionId }],
      }).success,
    ).toBe(false);
  });
});
