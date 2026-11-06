"use client";

import { MixerHorizontalIcon } from "@radix-ui/react-icons";
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import { MultiFilter } from "@/components/filters/multi-filter";
import { useUrlState } from "@/components/filters/use-url-state";
import { buttonClass } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { cx } from "@/lib/cx";

type Option = { value: string; label: string };

const PARAMS = [
  "status",
  "contact",
  "rso",
  "overdue",
  "min",
  "max",
  "archived",
  "page",
];

/** The finance list's filters, in the URL like the shared filter bar's. */
export function FinanceFilters({
  query,
  statuses,
  contacts,
  value,
}: {
  query: string;
  statuses: Option[];
  contacts: Option[];
  value: {
    statusIds: string[];
    contactId: string | null;
    overdue: boolean;
    includeArchived: boolean;
    min: string;
    max: string;
    rso: string;
  };
}) {
  const { apply, pending } = useUrlState(query);
  const [min, setMin] = useState(value.min);
  const [max, setMax] = useState(value.max);
  const [rso, setRso] = useState(value.rso);
  const [synced, setSynced] = useState(
    `${value.min}|${value.max}|${value.rso}`,
  );
  const key = `${value.min}|${value.max}|${value.rso}`;
  if (synced !== key) {
    setSynced(key);
    setMin(value.min);
    setMax(value.max);
    setRso(value.rso);
  }

  const amountActive = Boolean(value.min || value.max);
  const active =
    value.statusIds.length +
    (value.contactId ? 1 : 0) +
    (value.overdue ? 1 : 0) +
    (value.includeArchived ? 1 : 0) +
    (amountActive ? 1 : 0) +
    (value.rso ? 1 : 0);

  const toggle = (name: string, on: boolean) =>
    apply((p) => {
      if (on) p.set(name, "1");
      else p.delete(name);
      p.delete("page");
    });

  return (
    <div
      role="search"
      aria-label="Filters"
      className="flex flex-wrap items-center gap-2"
    >
      <MultiFilter
        label="Status"
        options={statuses}
        value={value.statusIds}
        onValueChange={(next) =>
          apply((p) => {
            if (next.length) p.set("status", next.join(","));
            else p.delete("status");
            p.delete("page");
          })
        }
      />
      <MultiFilter
        label="SGA contact"
        options={contacts}
        value={value.contactId ? [value.contactId] : []}
        onValueChange={(next) =>
          apply((p) => {
            const chosen = next.find((id) => id !== value.contactId) ?? next[0];
            if (chosen) p.set("contact", chosen);
            else p.delete("contact");
            p.delete("page");
          })
        }
      />
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            className={cx(
              buttonClass("secondary", "sm"),
              (amountActive || value.rso) && "border-brand bg-surface-selected",
            )}
          >
            <MixerHorizontalIcon aria-hidden="true" />
            Amount and RSO
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            aria-label="Amount and RSO"
            className="z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-sheet border border-line bg-surface-raised p-3 shadow-popover"
          >
            <p className="text-caption text-ink-muted">
              The amount is what was requested, in dollars.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label="At least"
                inputMode="decimal"
                placeholder="0.00"
                value={min}
                onChange={(e) => setMin(e.target.value)}
              />
              <TextField
                label="At most"
                inputMode="decimal"
                placeholder="5,000.00"
                value={max}
                onChange={(e) => setMax(e.target.value)}
              />
            </div>
            <TextField
              label="RSO name contains"
              value={rso}
              onChange={(e) => setRso(e.target.value)}
            />
            <button
              type="button"
              className={buttonClass("primary", "sm")}
              onClick={() =>
                apply((p) => {
                  for (const [name, v] of [
                    ["min", min],
                    ["max", max],
                    ["rso", rso],
                  ] as const) {
                    if (v.trim()) p.set(name, v.trim());
                    else p.delete(name);
                  }
                  p.delete("page");
                })
              }
            >
              Apply
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button
        type="button"
        aria-pressed={value.overdue}
        onClick={() => toggle("overdue", !value.overdue)}
        className={cx(
          buttonClass("secondary", "sm"),
          value.overdue && "border-brand bg-surface-selected",
        )}
      >
        Overdue only
      </button>
      <button
        type="button"
        aria-pressed={value.includeArchived}
        onClick={() => toggle("archived", !value.includeArchived)}
        className={cx(
          buttonClass("secondary", "sm"),
          value.includeArchived && "border-brand bg-surface-selected",
        )}
      >
        Show archived
      </button>
      {active > 0 && (
        <button
          type="button"
          onClick={() =>
            apply((p) => {
              for (const name of PARAMS) p.delete(name);
            })
          }
          className={buttonClass("quiet", "sm")}
        >
          Clear filters
        </button>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {pending ? "Updating the list" : ""}
      </span>
    </div>
  );
}
