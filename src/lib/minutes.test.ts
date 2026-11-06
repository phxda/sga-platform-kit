import { describe, expect, it } from "vitest";
import { defaultCategoryId, minutesSourceLine } from "@/lib/minutes";

const categories = [
  { id: "c-other", label: "Other", committeeId: null },
  { id: "c-aa", label: "Academic Affairs", committeeId: "aa" },
  { id: "c-ss", label: "Student Services", committeeId: "ss" },
];

describe("defaultCategoryId", () => {
  it("is the committee's own category", () => {
    expect(defaultCategoryId(categories, "ss")).toBe("c-ss");
  });

  it("falls back to Other, then to nothing", () => {
    expect(defaultCategoryId(categories, "fin")).toBe("c-other");
    expect(defaultCategoryId([categories[1]!], "fin")).toBe("");
  });
});

describe("minutesSourceLine", () => {
  it("says where a record came from", () => {
    expect(
      minutesSourceLine({
        committeeName: "Finance",
        meetingDate: "2026-11-02",
      }),
    ).toBe("From the Finance minutes of 2026-11-02.");
  });
});
