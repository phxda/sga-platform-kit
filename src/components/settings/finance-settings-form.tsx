"use client";

import { useState, useTransition, type FormEvent } from "react";
import { buttonClass, fieldClass } from "@/components/auth/auth-shell";
import { saveFinanceSettings } from "@/server/actions/settings";
import { Notice, noticeFor, type NoticeState } from "./notice";

/** Settings > Finance: how long a request may sit in one status before it is reminded. */
export function FinanceSettingsForm({ stallDays }: { stallDays: number }) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await saveFinanceSettings({
        stallDays: data.get("stallDays"),
      });
      setErrors(result.ok ? {} : (result.error.fieldErrors ?? {}));
      setNotice(noticeFor(result, "Finance settings saved."));
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-xl flex-col gap-4"
      noValidate
    >
      <Notice notice={notice} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="stall-days" className="text-table font-semibold">
          Stalled after (days)
        </label>
        <input
          id="stall-days"
          name="stallDays"
          type="number"
          min={1}
          max={365}
          defaultValue={stallDays}
          className={fieldClass}
        />
        <p className="text-table text-ink-muted">
          An open request that stays in one status this long is stalled. Its SGA
          contact gets one reminder per status, and it shows in My Work and on
          the Home Dashboard.
        </p>
        {errors.stallDays && (
          <p className="text-table text-ink-danger">{errors.stallDays[0]}</p>
        )}
      </div>
      <div>
        <button type="submit" disabled={pending} className={buttonClass}>
          Save finance settings
        </button>
      </div>
    </form>
  );
}
