"use client";

import { useActionState } from "react";
import { requestSignIn } from "@/server/actions/auth";
import { IDLE } from "@/lib/form-state";
import { buttonClass, fieldClass } from "./auth-shell";

export function SignInForm() {
  const [state, action, pending] = useActionState(requestSignIn, IDLE);
  const errorId = "sign-in-error";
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
          aria-describedby={state.status === "error" ? errorId : undefined}
          className={fieldClass}
        />
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      <div aria-live="polite">
        {state.status === "error" && (
          <p id={errorId} role="alert" className="text-table text-ink-danger">
            {state.message}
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
