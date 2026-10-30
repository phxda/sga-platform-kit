import { describe, expect, it } from "vitest";
import { emailTransport, parseAppEnv } from "./env";

describe("parseAppEnv", () => {
  it.each(["local", "preview", "production"] as const)(
    "accepts %s",
    (value) => {
      expect(parseAppEnv(value)).toBe(value);
    },
  );

  it("rejects an unset or unknown value", () => {
    expect(() => parseAppEnv(undefined)).toThrow(/APP_ENV must be one of/);
    expect(() => parseAppEnv("staging")).toThrow(/APP_ENV must be one of/);
  });
});

describe("emailTransport", () => {
  it("sends through Resend when a key is set", () => {
    expect(
      emailTransport({ APP_ENV: "production", RESEND_API_KEY: "re_test" }),
    ).toBe("resend");
  });

  it("writes to the console in local development without a key", () => {
    expect(emailTransport({ APP_ENV: "local" })).toBe("console");
  });

  it("refuses to run preview or production without a key", () => {
    expect(() => emailTransport({ APP_ENV: "preview" })).toThrow(
      /RESEND_API_KEY is required/,
    );
    expect(() =>
      emailTransport({ APP_ENV: "production", RESEND_API_KEY: "" }),
    ).toThrow(/RESEND_API_KEY is required/);
  });
});
