import { describe, expect, it } from "vitest";
import { attentionSummary } from "./my-work";

describe("attentionSummary", () => {
  it("says plainly when nothing is overdue", () => {
    expect(
      attentionSummary({
        overdueFollowUps: 0,
        overdueUpdates: 0,
        updateRequests: 0,
      }),
    ).toBe("Nothing overdue.");
  });
  it("counts each kind, singular and plural", () => {
    expect(
      attentionSummary({
        overdueFollowUps: 1,
        overdueUpdates: 2,
        updateRequests: 0,
      }),
    ).toBe("Needs you: 1 overdue follow-up, 2 overdue updates.");
    expect(
      attentionSummary({
        overdueFollowUps: 0,
        overdueUpdates: 1,
        updateRequests: 3,
      }),
    ).toBe("Needs you: 1 overdue update, 3 update requests.");
  });
});
