// Maps Postgres errors to ActionError (ARCHITECTURE.md 6.6).

import type { ActionError, DomainErrorKey } from "@/lib/action-result";

export type DbError = {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
  details?: string | null;
};

/** The custom SQLSTATEs the database raises, with the key the app uses (ARCHITECTURE.md 3.1). */
export const DOMAIN_ERRORS: Record<string, DomainErrorKey> = {
  SG001: "outcome_required",
  SG002: "closure_required",
  SG003: "status_kind_in_use",
  SG004: "invalid_custom_field",
  SG005: "position_scope",
  SG006: "invalid_link",
  SG007: "immutable",
  SG008: "abandon_not_allowed",
  SG009: "forbidden_change",
  SG010: "finance_outcome_required",
};

const FALLBACK: Record<DomainErrorKey, string> = {
  outcome_required: "Choose an outcome and explain it before closing.",
  closure_required: "Add an outcome and closure notes before closing.",
  status_kind_in_use: "That status is in use, so it can't change kind.",
  invalid_custom_field: "A custom field value is not valid.",
  position_scope: "That position needs a committee or class year.",
  invalid_link: "That link points at a record that doesn't exist.",
  immutable: "That value can't be changed.",
  abandon_not_allowed: "You can only abandon initiatives you originated.",
  forbidden_change: "You don't have permission to make that change.",
  finance_outcome_required: "Add an outcome note before closing the request.",
};

// Functions raise their own sentences, written for people, with hint 'show'.
const SHOW_HINT = "show";

export function toActionError(error: DbError): ActionError {
  const code = error.code ?? "";
  const message = error.message ?? "";
  const shown = error.hint === SHOW_HINT && message ? message : null;

  const domain = DOMAIN_ERRORS[code];
  if (domain) {
    const result: ActionError = {
      code: domain,
      message: message || FALLBACK[domain],
    };
    // The custom field trigger names the field's key in DETAIL, so forms can mark it.
    if (domain === "invalid_custom_field" && error.details) {
      result.fieldErrors = {
        [`customFields.${error.details}`]: [result.message],
      };
    }
    return result;
  }
  switch (code) {
    case "42501":
      return {
        code: "forbidden",
        message: shown ?? "You don't have permission to do that.",
      };
    case "23505":
      return { code: "conflict", message: shown ?? "That already exists." };
    case "23503":
      return {
        code: "invalid",
        message: shown ?? "That refers to a record that no longer exists.",
      };
    case "23514":
    case "22P02":
    case "22023":
      return { code: "invalid", message: shown ?? "That value isn't valid." };
    case "P0002":
      return { code: "not_found", message: shown ?? "That wasn't found." };
    default:
      return {
        code: "unknown",
        message: "Something went wrong. Your input is kept; try again.",
      };
  }
}
