"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field-styles";
import { RecordRef } from "@/components/ui/record-ref";
import { Select } from "@/components/ui/select";
import {
  parseRecordRef,
  RECORD_TYPE_LABELS,
  RECORD_TYPES,
  type RecordType,
} from "@/lib/record-types";
import { searchRecords } from "@/server/actions/links";
import type { LinkCandidate } from "@/server/queries/links";

/**
 * Reusable "Link records" picker: type filter, title search, and pasted record IDs
 * (`COM-0108` resolves straight to that record). Calls `onPick` with the chosen record;
 * records in `excluded` (what it is already linked to) are shown as unavailable, and the
 * record itself (`self`) not at all.
 */
export function RecordPicker({
  onPick,
  self,
  excluded,
  allowedTypes = RECORD_TYPES,
  pending = false,
  pickLabel = "Link",
}: {
  onPick: (record: LinkCandidate) => void;
  /** `type:id` of the record being linked, left out of the results. */
  self?: string;
  /** `type:id` keys that cannot be picked. */
  excluded: ReadonlySet<string>;
  allowedTypes?: readonly RecordType[];
  pending?: boolean;
  /** The verb on each result's button ("Choose" when picking where a document goes). */
  pickLabel?: string;
}) {
  const uid = useId();
  const [type, setType] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LinkCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    const handle = setTimeout(async () => {
      const result = await searchRecords({
        q: query,
        types: type === "all" ? [...allowedTypes] : [type],
      });
      if (request !== latest.current) return;
      if (result.ok) {
        setResults(result.data);
        setError(null);
      } else {
        setError(result.error.message);
      }
    }, 200);
    return () => clearTimeout(handle);
  }, [query, type, allowedTypes]);

  const matches = results?.filter((r) => `${r.type}:${r.id}` !== self);
  const pasted = parseRecordRef(query);
  const typeOptions = [
    { value: "all", label: "All record types" },
    ...allowedTypes.map((t) => ({ value: t, label: RECORD_TYPE_LABELS[t] })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <Select
        label="Record type"
        options={typeOptions}
        value={type}
        onValueChange={setType}
      />
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${uid}-q`}
          className="text-table font-semibold text-ink"
        >
          Search by title or paste an ID
        </label>
        <input
          id={`${uid}-q`}
          type="search"
          autoComplete="off"
          placeholder="Title, or an ID such as COM-0108"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-describedby={`${uid}-hint`}
          className={`${inputClass} h-10`}
        />
        <p id={`${uid}-hint`} className="text-caption text-ink-muted">
          {pasted
            ? `Looking up ${pasted.ref}.`
            : "Results are limited to a few per type; narrow the search to find more."}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
      <ul
        aria-label="Matching records"
        aria-busy={results === null}
        className="-mx-1 max-h-72 divide-y divide-line overflow-y-auto"
      >
        {matches?.length === 0 && (
          <li className="px-1 py-3 text-table text-ink-muted">
            No records match.
          </li>
        )}
        {matches?.map((record) => {
          const unavailable = excluded.has(`${record.type}:${record.id}`);
          return (
            <li
              key={`${record.type}:${record.id}`}
              className="flex items-center justify-between gap-3 px-1 py-2"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-table text-ink">
                  {record.title}
                </span>
                <span className="flex items-center gap-2 text-caption text-ink-muted">
                  {RECORD_TYPE_LABELS[record.type]}
                  {record.ref && <RecordRef id={record.ref} />}
                </span>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={unavailable || pending}
                aria-label={`${unavailable ? "Already linked" : pickLabel} ${record.title}`}
                onClick={() => onPick(record)}
              >
                {unavailable ? "Linked" : pickLabel}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
