import { describe, expect, it } from "vitest";
import { autofillOffered } from "./run";

describe("autofillOffered (the button is hidden unless on and keyed)", () => {
  const on = { enabled: true, monthlyLimit: null, callsThisMonth: 0 };
  it("shows only with the switch on and a key", () => {
    expect(autofillOffered(on, true)).toBe(true);
    expect(autofillOffered({ ...on, enabled: false }, true)).toBe(false);
    expect(autofillOffered(on, false)).toBe(false);
    expect(autofillOffered(null, true)).toBe(false);
  });
});
