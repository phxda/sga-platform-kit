import { describe, expect, it } from "vitest";
import { DOMAIN_ERRORS, toActionError } from "./db-errors";

describe("toActionError", () => {
  it("maps every domain SQLSTATE SG001 to SG010 to its key, using the database message", () => {
    expect(Object.keys(DOMAIN_ERRORS)).toHaveLength(10);
    for (const [code, key] of Object.entries(DOMAIN_ERRORS)) {
      const error = toActionError({ code, message: "Written for people." });
      expect(error).toEqual({ code: key, message: "Written for people." });
    }
  });

  it("maps SG008 and SG009, which abandon and originator guards raise", () => {
    expect(toActionError({ code: "SG008", message: "" }).code).toBe(
      "abandon_not_allowed",
    );
    expect(toActionError({ code: "SG009", message: "" }).code).toBe(
      "forbidden_change",
    );
  });

  it("maps SG010, the finance outcome-note guard (task 11.1)", () => {
    expect(toActionError({ code: "SG010", message: "" })).toEqual({
      code: "finance_outcome_required",
      message: "Add an outcome note before closing the request.",
    });
  });

  it("maps permission, conflict and reference errors", () => {
    expect(toActionError({ code: "42501" })).toEqual({
      code: "forbidden",
      message: "You don't have permission to do that.",
    });
    expect(toActionError({ code: "23505" }).code).toBe("conflict");
    expect(toActionError({ code: "23503" }).code).toBe("invalid");
    expect(toActionError({ code: "23514" }).code).toBe("invalid");
  });

  it("shows messages the database marked for people with hint 'show'", () => {
    expect(
      toActionError({
        code: "23505",
        message: "a@b.edu is already a member.",
        hint: "show",
      }),
    ).toEqual({ code: "conflict", message: "a@b.edu is already a member." });
  });

  it("never leaks unknown database text", () => {
    expect(
      toActionError({ code: "XX000", message: "relation foo does not exist" }),
    ).toEqual({
      code: "unknown",
      message: "Something went wrong. Your input is kept; try again.",
    });
  });

  it("marks the custom field the trigger named in DETAIL (task 3.1)", () => {
    expect(
      toActionError({
        code: "SG004",
        message: "Choose one of the options for Season.",
        details: "season",
      }),
    ).toEqual({
      code: "invalid_custom_field",
      message: "Choose one of the options for Season.",
      fieldErrors: {
        "customFields.season": ["Choose one of the options for Season."],
      },
    });
  });

  it("shows the delete guard's sentence for a definition in use", () => {
    expect(
      toActionError({
        code: "23503",
        message: "Budget has a value on 3 records. Archive it instead.",
        hint: "show",
      }).message,
    ).toBe("Budget has a value on 3 records. Archive it instead.");
  });
});
