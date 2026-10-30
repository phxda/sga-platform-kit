/**
 * Prototype-only building blocks. Task 2.2 rebuilds these as real components
 * in src/components/ui (on Radix); these exist so the prototypes show the look.
 */
import { CopyIcon } from "@radix-ui/react-icons";
import type { ReactNode } from "react";
import { StatusGlyph } from "@/components/ui/status-glyph";
import {
  DEFAULT_STATUS_LABEL,
  STATUS_KIND_CLASSES,
  type StatusKind,
} from "@/lib/status-kinds";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet";
type ButtonSize = "sm" | "md";

/**
 * Class list for a button. Never append a conflicting utility (`px-0`,
 * `hidden`) afterwards: Tailwind resolves conflicts by stylesheet order, not
 * class order. Use `icon` for square icon buttons and a wrapper to hide one.
 */
export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  icon = false,
) {
  return cx(
    "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control text-table font-semibold whitespace-nowrap",
    "transition-colors duration-150 ease-standard",
    size === "sm" ? "h-8" : "h-9",
    icon
      ? size === "sm"
        ? "w-8"
        : "w-9"
      : size === "sm"
        ? "px-2.5"
        : "px-3.5",
    variant === "primary" && "bg-brand text-on-brand hover:bg-brand-hover",
    variant === "secondary" &&
      "border border-line-strong bg-surface text-ink hover:bg-surface-hover",
    variant === "ghost" && "text-ink-link hover:bg-surface-hover",
    variant === "quiet" &&
      "text-ink-muted hover:bg-surface-hover hover:text-ink",
  );
}

export function Kbd({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "brand";
}) {
  return (
    <kbd
      className={cx(
        // Shortcut hints are hidden on phones, where there is no keyboard.
        "hidden h-5 min-w-5 items-center justify-center rounded-[3px] border px-1 font-sans text-caption font-semibold md:inline-flex",
        tone === "brand"
          ? "border-on-brand/40 text-on-brand"
          : "border-line bg-surface-sunken text-ink-muted",
      )}
    >
      {children}
    </kbd>
  );
}

/** Copyable record reference. IDs are the only text set in IBM Plex Mono. */
export function RecordId({
  id,
  copy = false,
  className,
}: {
  id: string;
  copy?: boolean;
  className?: string;
}) {
  return (
    <span className={cx("inline-flex items-center gap-1", className)}>
      <span className="font-mono text-table font-medium tracking-tight text-ink-muted tabular-nums">
        {id}
      </span>
      {copy && (
        <button
          type="button"
          className="inline-flex size-6 items-center justify-center rounded-control text-ink-subtle hover:bg-surface-hover hover:text-ink"
          aria-label={`Copy ${id}`}
          title="Copy ID"
        >
          <CopyIcon aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

/** Status shown as glyph plus label, never colour alone. */
export function Status({
  kind,
  label = DEFAULT_STATUS_LABEL[kind],
  size = "md",
  bare = false,
}: {
  kind: StatusKind;
  label?: string;
  size?: "sm" | "md";
  /** Glyph and coloured label without the tinted badge background. */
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

export function Avatar({
  initials,
  size = 24,
}: {
  initials: string;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-surface-selected text-caption font-semibold text-ink"
    >
      {initials}
    </span>
  );
}

export function PersonChip({
  name,
  initials,
  note,
}: {
  name: string;
  initials: string;
  note?: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar initials={initials} size={22} />
      <span className="min-w-0 truncate text-table text-ink">
        {name}
        {note && <span className="text-ink-muted"> ({note})</span>}
      </span>
    </span>
  );
}

export function CommitteeChip({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[4px] border border-line-strong text-caption font-semibold text-ink-muted"
      >
        {name
          .split(/[\s,]+/)
          .filter((word) => /^[A-Z]/.test(word))
          .slice(0, 2)
          .map((word) => word[0])
          .join("")}
      </span>
      <span className="min-w-0 truncate text-table text-ink">{name}</span>
    </span>
  );
}

export function Panel({
  children,
  className,
  as: Tag = "section",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "aside";
  "aria-labelledby"?: string;
}) {
  return (
    <Tag
      className={cx("rounded-panel border border-line bg-surface", className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function PanelHeading({
  id,
  children,
  aside,
}: {
  id?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
      <h2
        id={id}
        className="font-display text-lead font-semibold tracking-[-0.005em] text-ink"
      >
        {children}
      </h2>
      {aside && <div className="text-table text-ink-muted">{aside}</div>}
    </div>
  );
}
