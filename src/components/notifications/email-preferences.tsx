"use client";

import { useState, useTransition } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ALWAYS_EMAIL_EVENTS,
  EVENT_LABELS,
  PREFERENCE_EVENTS,
  emailEnabled,
  type NotificationEvent,
  type PreferenceEvent,
} from "@/lib/notifications";
import { setEmailPreference } from "@/server/actions/notifications";

/** Which events also send email. The in-app notification always happens. Own preferences only. */
export function EmailPreferences({
  initial,
}: {
  initial: Partial<Record<NotificationEvent, boolean>>;
}) {
  const [values, setValues] = useState<Record<PreferenceEvent, boolean>>(
    () =>
      Object.fromEntries(
        PREFERENCE_EVENTS.map((event) => [event, emailEnabled(initial, event)]),
      ) as Record<PreferenceEvent, boolean>,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const change = (event: PreferenceEvent, next: boolean) => {
    const previous = values[event];
    setValues((current) => ({ ...current, [event]: next }));
    setNotice(null);
    setError(null);
    startTransition(async () => {
      const result = await setEmailPreference({ event, emailEnabled: next });
      if (result.ok) {
        setNotice(`${EVENT_LABELS[event]}: email ${next ? "on" : "off"}.`);
      } else {
        setValues((current) => ({ ...current, [event]: previous }));
        setError(result.error.message);
      }
    });
  };

  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="text-table text-ink-muted">
        Every event appears in your notifications. Choose which ones also send
        you an email.
      </p>
      <ul className="flex flex-col gap-2.5">
        {PREFERENCE_EVENTS.map((event) => (
          <li key={event}>
            <Checkbox
              label={`Email me: ${EVENT_LABELS[event]}`}
              checked={values[event]}
              disabled={pending}
              onCheckedChange={(next) => change(event, next)}
            />
          </li>
        ))}
      </ul>
      <p className="text-caption text-ink-muted">
        Reminders and escalations for overdue items always send an email (
        {ALWAYS_EMAIL_EVENTS.map((event) =>
          EVENT_LABELS[event].toLowerCase(),
        ).join("; ")}
        ).
      </p>
      <p role="status" data-testid="notice" className="min-h-5 text-table">
        {error ? <span className="text-danger">{error}</span> : (notice ?? "")}
      </p>
    </div>
  );
}
