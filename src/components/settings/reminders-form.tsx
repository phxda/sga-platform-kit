"use client";

import { useState, useTransition, type FormEvent } from "react";
import { buttonClass, fieldClass } from "@/components/auth/auth-shell";
import { Notice, noticeFor, type NoticeState } from "./notice";
import { saveReminderSettings } from "@/server/actions/settings";

export function RemindersForm({
  overdueUpdateDays,
  escalationDelayDays,
  positions,
  selected,
}: {
  overdueUpdateDays: number;
  escalationDelayDays: number;
  positions: { id: string; name: string }[];
  selected: string[];
}) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [chosen, setChosen] = useState(new Set(selected));
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await saveReminderSettings({
        overdueUpdateDays: data.get("overdueUpdateDays"),
        escalationDelayDays: data.get("escalationDelayDays"),
        positionIds: [...chosen],
      });
      setErrors(result.ok ? {} : (result.error.fieldErrors ?? {}));
      setNotice(noticeFor(result, "Reminder settings saved."));
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-2xl flex-col gap-5"
      noValidate
    >
      <Notice notice={notice} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="overdue-days" className="text-table font-semibold">
            Overdue after (days)
          </label>
          <input
            id="overdue-days"
            name="overdueUpdateDays"
            type="number"
            min={1}
            max={365}
            defaultValue={overdueUpdateDays}
            className={fieldClass}
          />
          <p className="text-table text-ink-muted">
            An initiative with no progress update for this many days is overdue.
          </p>
          {errors.overdueUpdateDays && (
            <p className="text-table text-ink-danger">
              {errors.overdueUpdateDays[0]}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="escalation-days" className="text-table font-semibold">
            Escalate after (days)
          </label>
          <input
            id="escalation-days"
            name="escalationDelayDays"
            type="number"
            min={0}
            max={90}
            defaultValue={escalationDelayDays}
            className={fieldClass}
          />
          <p className="text-table text-ink-muted">
            Days after the reminder before the recipients below are notified. 0
            means at the same time.
          </p>
          {errors.escalationDelayDays && (
            <p className="text-table text-ink-danger">
              {errors.escalationDelayDays[0]}
            </p>
          )}
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-table font-semibold">
          Escalation recipients
        </legend>
        <p className="text-table text-ink-muted">
          Everyone holding one of these positions is notified.
        </p>
        {positions.map((position) => (
          <label
            key={position.id}
            className="flex items-center gap-2 text-body"
          >
            <input
              type="checkbox"
              checked={chosen.has(position.id)}
              onChange={(e) =>
                setChosen((current) => {
                  const next = new Set(current);
                  if (e.target.checked) next.add(position.id);
                  else next.delete(position.id);
                  return next;
                })
              }
            />
            {position.name}
          </label>
        ))}
      </fieldset>

      <div>
        <button type="submit" disabled={pending} className={buttonClass}>
          Save reminder settings
        </button>
      </div>
    </form>
  );
}
