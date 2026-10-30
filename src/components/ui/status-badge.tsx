import { cx } from "@/lib/cx";
import {
  DEFAULT_STATUS_LABEL,
  STATUS_KIND_CLASSES,
  type StatusKind,
} from "@/lib/status-kinds";
import { StatusGlyph } from "./status-glyph";

/** Status shown as glyph plus label, never colour alone. */
export function StatusBadge({
  kind,
  label = DEFAULT_STATUS_LABEL[kind],
  size = "md",
  bare = false,
}: {
  kind: StatusKind;
  label?: string;
  size?: "sm" | "md";
  /** Glyph and coloured label without the tinted background. */
  bare?: boolean;
}) {
  const classes = STATUS_KIND_CLASSES[kind];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 font-semibold whitespace-nowrap",
        size === "sm" ? "text-caption" : "text-table",
        classes.fg,
        !bare && cx(classes.tint, "rounded-control px-1.5 py-0.5"),
      )}
    >
      <StatusGlyph kind={kind} size={size === "sm" ? 13 : 14} />
      {label}
    </span>
  );
}

/**
 * Outcome of a finished initiative. Neutral and glyph-free on purpose: status
 * carries colour and shape, the outcome is a plain judgement. Unset shows why.
 */
export function OutcomeBadge({
  outcome,
  size = "md",
}: {
  outcome: string | null | undefined;
  size?: "sm" | "md";
}) {
  const text = size === "sm" ? "text-caption" : "text-table";
  if (!outcome) {
    return (
      <span className={cx(text, "text-ink-muted")}>
        Not set. Required when completed or abandoned.
      </span>
    );
  }
  return (
    <span
      className={cx(
        text,
        "inline-flex items-center rounded-control border border-line-strong bg-surface-sunken px-1.5 py-0.5 font-semibold whitespace-nowrap text-ink",
      )}
    >
      {outcome}
    </span>
  );
}
