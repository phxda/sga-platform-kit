/**
 * The fixed status kinds every configurable initiative status maps to.
 * Metrics count by kind, and custom statuses inherit their kind's glyph and colour.
 */
export const STATUS_KINDS = [
  "proposed",
  "planned",
  "active",
  "attention",
  "paused",
  "done",
  "discontinued",
] as const;

export type StatusKind = (typeof STATUS_KINDS)[number];

/** The default label for each kind (the seeded status names). */
export const DEFAULT_STATUS_LABEL: Record<StatusKind, string> = {
  proposed: "Proposed",
  planned: "Planned",
  active: "In Progress",
  attention: "Requires Attention",
  paused: "On Hold",
  done: "Completed",
  discontinued: "Abandoned / Discontinued",
};

/** Tailwind classes for a kind: text/glyph colour and badge tint. */
export const STATUS_KIND_CLASSES: Record<
  StatusKind,
  { fg: string; tint: string; fill: string }
> = {
  proposed: {
    fg: "text-status-proposed",
    tint: "bg-status-proposed-tint",
    fill: "bg-status-proposed",
  },
  planned: {
    fg: "text-status-planned",
    tint: "bg-status-planned-tint",
    fill: "bg-status-planned",
  },
  active: {
    fg: "text-status-active",
    tint: "bg-status-active-tint",
    fill: "bg-status-active",
  },
  attention: {
    fg: "text-status-attention",
    tint: "bg-status-attention-tint",
    fill: "bg-status-attention",
  },
  paused: {
    fg: "text-status-paused",
    tint: "bg-status-paused-tint",
    fill: "bg-status-paused",
  },
  done: {
    fg: "text-status-done",
    tint: "bg-status-done-tint",
    fill: "bg-status-done",
  },
  discontinued: {
    fg: "text-status-discontinued",
    tint: "bg-status-discontinued-tint",
    fill: "bg-status-discontinued",
  },
};
