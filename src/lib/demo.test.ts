import { describe, expect, it } from "vitest";
import { devSignInAllowed, isDemoEmail } from "./demo";

describe("demo sign-in gate", () => {
  it("is open only for APP_ENV exactly local", () => {
    expect(devSignInAllowed({ APP_ENV: "local" })).toBe(true);
    for (const value of ["production", "preview", "Local", "", undefined]) {
      expect(devSignInAllowed({ APP_ENV: value })).toBe(false);
    }
    expect(devSignInAllowed({})).toBe(false);
  });

  it("recognises only demo-domain emails", () => {
    expect(isDemoEmail("Chair@Demo.SGA.test")).toBe(true);
    expect(isDemoEmail("chair@jhu.edu")).toBe(false);
    expect(isDemoEmail("chair@demo.sga.test.evil.com")).toBe(false);
    expect(isDemoEmail("x@notdemo.sga.test")).toBe(false);
  });
});
