"use client";

import { useActionState } from "react";
import { confirmProfile } from "@/server/actions/auth";
import { IDLE } from "@/lib/form-state";
import { buttonClass, fieldClass } from "./auth-shell";

export function ProfileForm({
  fullName,
  preferredName,
}: {
  fullName: string;
  preferredName: string;
}) {
  const [state, action, pending] = useActionState(confirmProfile, IDLE);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fullName" className="text-table font-semibold">
          Full name
        </label>
        <input
          id="fullName"
          name="fullName"
          defaultValue={fullName}
          autoComplete="name"
          required
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? "fullName-error" : undefined}
          className={fieldClass}
        />
        {errors.fullName && (
          <p id="fullName-error" className="text-table text-ink-danger">
            {errors.fullName[0]}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="preferredName" className="text-table font-semibold">
          Preferred name
        </label>
        <input
          id="preferredName"
          name="preferredName"
          defaultValue={preferredName}
          autoComplete="nickname"
          aria-describedby="preferredName-hint"
          className={fieldClass}
        />
        <p id="preferredName-hint" className="text-caption text-ink-muted">
          Shown across the platform instead of your full name. Optional.
        </p>
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Confirm and continue"}
      </button>
      {state.status === "error" && !state.fieldErrors && (
        <p role="alert" className="text-table text-ink-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}
