"use client";

import { useState, useTransition, type FormEvent } from "react";
import { buttonClass, fieldClass } from "@/components/auth/auth-shell";
import { Notice, noticeFor, type NoticeState } from "./notice";
import { saveAutofillSettings } from "@/server/actions/settings";

export function AutofillForm({
  enabled,
  monthlyLimit,
  effectiveLimit,
  calls,
  minutesCalls,
  minutesEnabled,
}: {
  enabled: boolean;
  monthlyLimit: number | null;
  effectiveLimit: number;
  calls: number;
  minutesCalls: number;
  minutesEnabled: boolean;
}) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [on, setOn] = useState(enabled);
  const [minutesOn, setMinutesOn] = useState(minutesEnabled);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await saveAutofillSettings({
        enabled: on,
        minutesEnabled: minutesOn,
        monthlyLimit: data.get("monthlyLimit"),
      });
      setErrors(result.ok ? {} : (result.error.fieldErrors ?? {}));
      setNotice(noticeFor(result, "Autofill settings saved."));
    });
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <p data-testid="autofill-usage" className="text-body">
        This month: <strong>{calls}</strong> of{" "}
        <strong>{effectiveLimit}</strong> uploads used.
      </p>
      <p data-testid="minutes-usage" className="text-body">
        Meeting minutes: <strong>{minutesCalls}</strong> of this month&apos;s
        uploads {minutesCalls === 1 ? "was" : "were"} minutes (the rest are
        screenshots and PDFs).
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Notice notice={notice} />
        <label className="flex items-center gap-2 text-body">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => setOn(e.target.checked)}
          />
          Autofill from screenshots and PDFs is on
        </label>
        <label className="flex items-center gap-2 text-body">
          <input
            type="checkbox"
            data-testid="minutes-enabled"
            checked={minutesOn}
            onChange={(e) => setMinutesOn(e.target.checked)}
          />
          Meeting minutes processing is on
        </label>
        <p className="-mt-2 text-table text-ink-muted">
          Turn this off to stop minutes uploads while autofill stays on. Minutes
          also stop when autofill above is off. Uploaded minutes are sent to the
          Anthropic API when processed.
        </p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="autofill-limit" className="text-table font-semibold">
            Monthly upload limit
          </label>
          <input
            id="autofill-limit"
            name="monthlyLimit"
            type="number"
            min={1}
            defaultValue={monthlyLimit ?? ""}
            placeholder={`Default (${effectiveLimit})`}
            className={`${fieldClass} max-w-xs`}
          />
          <p className="text-table text-ink-muted">
            Leave blank to use the platform default. Once the month&apos;s limit
            is reached, uploads stop until next month.
          </p>
          {errors.monthlyLimit && (
            <p className="text-table text-ink-danger">
              {errors.monthlyLimit[0]}
            </p>
          )}
        </div>
        <div>
          <button type="submit" disabled={pending} className={buttonClass}>
            Save autofill settings
          </button>
        </div>
      </form>
    </div>
  );
}
