"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { formatDateTime, timeHm, todayIso } from "@/lib/dates";
import { addResponse } from "@/server/actions/communications";
import type { CommunicationRecord } from "@/server/queries/communications";

const SOMEONE_ELSE = "__someone_else__";

/**
 * Responses received: who said what, and when. "Record a response" adds one; on a
 * communication still awaiting a response it can also move the status to Responded.
 */
export function Responses({
  record,
  canEdit,
  awaiting,
}: {
  record: CommunicationRecord;
  canEdit: boolean;
  /** The status is still "awaiting response". */
  awaiting: boolean;
}) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState("");
  const [who, setWho] = useState(record.contact.id);
  const [name, setName] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [markResponded, setMarkResponded] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const formRef = useFocusInvalid(fieldErrors);

  function begin() {
    setSummary("");
    setWho(record.contact.id);
    setName("");
    setDay(todayIso());
    setTime(timeHm());
    setMarkResponded(true);
    setMessage(null);
    setFieldErrors({});
    setOpen(true);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await addResponse({
        communicationId: record.id,
        summary,
        responderContactId: who === SOMEONE_ELSE ? "" : who,
        responderName: who === SOMEONE_ELSE ? name : "",
        receivedOn: day ?? "",
        receivedTime: time,
        markResponded: awaiting && markResponded,
      });
      if (!result.ok) {
        setMessage(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      setOpen(false);
    });
  }

  return (
    <Panel aria-labelledby="responses">
      <PanelHeading
        id="responses"
        aside={
          <span className="tabular-nums">{record.responses.length} total</span>
        }
      >
        Responses
      </PanelHeading>
      {record.responses.length === 0 ? (
        <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
          No response recorded yet. Record what was said, by whom and when.
        </p>
      ) : (
        <ul className="divide-y divide-line" data-testid="responses">
          {record.responses.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 px-4 py-3 sm:px-5">
              <p className="flex flex-wrap items-baseline gap-x-3 text-table text-ink-muted">
                {r.responderContact ? (
                  <Link
                    href={`/contacts/${r.responderContact.ref}`}
                    className="font-semibold text-ink-link hover:underline"
                  >
                    {r.responderName}
                  </Link>
                ) : (
                  <span className="font-semibold text-ink">
                    {r.responderName}
                  </span>
                )}
                <span className="tabular-nums">
                  {formatDateTime(r.receivedAt)}
                </span>
              </p>
              <p className="max-w-[68ch] whitespace-pre-line text-body text-ink">
                {r.summary}
              </p>
            </li>
          ))}
        </ul>
      )}
      {canEdit && !open && (
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <Button size="sm" variant="secondary" onClick={begin}>
            Record a response
          </Button>
        </div>
      )}
      {canEdit && open && (
        <form
          ref={formRef}
          onSubmit={submit}
          aria-label="Record a response"
          noValidate
          className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:max-w-lg sm:px-5"
        >
          <TextArea
            label="What was said"
            required
            rows={3}
            autoFocus
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            error={fieldErrors.summary?.[0]}
          />
          <Select
            label="Who responded"
            value={who}
            onValueChange={setWho}
            options={[
              { value: record.contact.id, label: record.contact.name },
              { value: SOMEONE_ELSE, label: "Someone else" },
            ]}
            error={fieldErrors.responderContactId?.[0]}
          />
          {who === SOMEONE_ELSE && (
            <TextField
              label="Their name"
              required
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={fieldErrors.responderContactId?.[0]}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePicker
              label="Received on"
              value={day}
              onValueChange={setDay}
              error={fieldErrors.receivedOn?.[0]}
            />
            <TextField
              label="Time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              error={fieldErrors.receivedTime?.[0]}
            />
          </div>
          {awaiting && (
            <Checkbox
              label="Mark the communication as responded"
              checked={markResponded}
              onCheckedChange={setMarkResponded}
            />
          )}
          {message && !Object.keys(fieldErrors).length && (
            <p role="alert" className="text-table text-ink-danger">
              {message}
            </p>
          )}
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              variant="primary"
              disabled={pending || !summary.trim()}
            >
              {pending ? "Saving" : "Save response"}
            </Button>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
