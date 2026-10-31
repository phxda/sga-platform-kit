"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { formatDate } from "@/lib/dates";
import { resetCalendarToken } from "@/server/actions/calendar";

/**
 * The private ICS link (D10). Only a hash of the token is stored, so the link is shown once,
 * when it is created or reset; resetting makes the previous link stop working.
 */
export function SubscribePanel({
  createdAt,
  lastAccessedAt,
}: {
  createdAt: string | null;
  lastAccessedAt: string | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [created, setCreated] = useState(createdAt);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  function reset() {
    start(async () => {
      const result = await resetCalendarToken();
      if (!result.ok) return setError(result.error.message);
      setError(null);
      setCopied(false);
      setCreated(new Date().toISOString());
      setUrl(`${window.location.origin}/api/calendar/${result.data.token}`);
    });
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard unavailable: the field below can still be selected by hand.
    }
  }

  return (
    <Panel className="mt-5" aria-labelledby="subscribe">
      <PanelHeading id="subscribe">Subscribe</PanelHeading>
      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        <p className="text-ink-muted">
          Add your deadlines, initiative target dates and meetings to Google
          Calendar, Outlook or Apple Calendar with a private link. Anyone with
          the link can see your calendar, so keep it to yourself.
        </p>
        {url ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="calendar-link" className="text-table font-semibold">
              Your private link
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="calendar-link"
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
                className="h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 font-mono text-table text-ink"
              />
              <Button variant="secondary" onClick={copy}>
                {copied ? "Copied" : "Copy link"}
              </Button>
            </div>
            <p className="text-caption text-ink-muted">
              This is the only time the link is shown. Copy it now.
            </p>
          </div>
        ) : created ? (
          <p className="text-table text-ink-muted">
            Your link was created {formatDate(created)}
            {lastAccessedAt
              ? ` and last used ${formatDate(lastAccessedAt)}`
              : " and hasn't been used yet"}
            . For safety it is not shown again. Reset it to get a new link.
          </p>
        ) : (
          <p className="text-table text-ink-muted">
            You do not have a link yet.
          </p>
        )}
        {error && (
          <p role="alert" className="text-table text-ink-danger">
            {error}
          </p>
        )}
        <div>
          <Button
            variant={created ? "secondary" : "primary"}
            disabled={pending}
            onClick={reset}
          >
            {created ? "Reset link" : "Create link"}
          </Button>
          {created && (
            <span className="ml-3 text-caption text-ink-muted">
              The old link stops working.
            </span>
          )}
        </div>
      </div>
    </Panel>
  );
}
