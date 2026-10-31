"use client";

import { useActionState } from "react";
import { requestSignIn } from "@/server/actions/auth";
import { IDLE } from "@/lib/form-state";
import { buttonClass, fieldClass } from "./auth-shell";

/**
 * `notice` is the message the page was opened with (?error=). The form owns the one alert on
 * the page: the notice shows in it until the form has its own error or has sent a link.
 */
export function SignInForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState(requestSignIn, IDLE);
  const errorId = "sign-in-error";
  const errorMessage =
    state.status === "error"
      ? state.message
      : state.status === "idle"
        ? notice
        : undefined;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-table font-semibold">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={state.status === "error"}
          aria-describedby={errorMessage ? errorId : undefined}
          className={fieldClass}
        />
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      <div aria-live="polite">
        {errorMessage && (
          <p id={errorId} role="alert" className="text-table text-ink-danger">
            {errorMessage}
          </p>
        )}
        {state.status === "sent" && (
          <p role="status" className="text-table text-ink">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
