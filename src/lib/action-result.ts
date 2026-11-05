// What every Server Action returns (ARCHITECTURE.md 6.3). Expected failures return; they never throw.

/** Keys of the domain errors raised by the database (ARCHITECTURE.md 3.1). */
export type DomainErrorKey =
  | "outcome_required"
  | "closure_required"
  | "status_kind_in_use"
  | "invalid_custom_field"
  | "position_scope"
  | "invalid_link"
  | "immutable"
  | "abandon_not_allowed"
  | "forbidden_change"
  | "finance_outcome_required";

export type ActionError = {
  code:
    | "invalid"
    | "forbidden"
    | "not_found"
    | "conflict"
    | DomainErrorKey
    | "unknown";
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: ActionError };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(
  code: ActionError["code"],
  message: string,
  fieldErrors?: Record<string, string[]>,
): ActionResult<never> {
  return { ok: false, error: { code, message, fieldErrors } };
}

/** A Zod failure as an "invalid" result: the first message, plus every message by field path. */
export function invalidInput(error: {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}): ActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  const first = error.issues[0]?.message ?? "Check the form and try again.";
  return fail("invalid", first, fieldErrors);
}
