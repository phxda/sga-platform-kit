import { describe, expect, it } from "vitest";
import { needsSave, saveLabel, sameNote } from "./notebook-autosave";

describe("notebook autosave rules", () => {
  it("compares titles and bodies exactly", () => {
    expect(sameNote({ title: "a", body: "b" }, { title: "a", body: "b" })).toBe(
      true,
    );
    expect(
      sameNote({ title: "a", body: "b" }, { title: "a", body: "b " }),
    ).toBe(false);
  });

  it("does not save what is already saved", () => {
    const note = { title: "Plan", body: "Call the registrar" };
    expect(needsSave(note, { ...note }, true)).toBe(false);
  });

  it("saves a change to a saved note, even down to nothing", () => {
    expect(
      needsSave({ title: "", body: "" }, { title: "Plan", body: "Call" }, true),
    ).toBe(true);
  });

  it("creates a new note only once it has text", () => {
    expect(needsSave({ title: "", body: "" }, null, false)).toBe(false);
    expect(needsSave({ title: "  ", body: "\n" }, null, false)).toBe(false);
    expect(needsSave({ title: "", body: "First thought" }, null, false)).toBe(
      true,
    );
    expect(needsSave({ title: "Idea", body: "" }, null, false)).toBe(true);
  });

  it("labels the indicator", () => {
    expect(saveLabel({ kind: "idle" })).toBe("");
    expect(saveLabel({ kind: "saving" })).toBe("Saving");
    expect(saveLabel({ kind: "saved" })).toBe("Saved");
    expect(saveLabel({ kind: "error", message: "x" })).toBe("Not saved");
  });
});
