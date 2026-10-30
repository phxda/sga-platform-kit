/* eslint-disable @next/next/no-img-element */
import { cx } from "@/lib/cx";

export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0]![0]!;
  const last = words.length > 1 ? words[words.length - 1]![0]! : "";
  return (first + last).toUpperCase();
}

/** Initials on `surface-selected`, or an image. Decorative: the name sits beside it. */
export function Avatar({
  initials,
  name,
  src,
  size = 24,
}: {
  initials?: string;
  name?: string;
  src?: string;
  size?: number;
}) {
  const text = initials ?? (name ? initialsOf(name) : "?");
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-selected text-caption font-semibold text-ink"
    >
      {src ? <img src={src} alt="" className="size-full object-cover" /> : text}
    </span>
  );
}

export function PersonChip({
  name,
  initials,
  note,
  src,
  size = 22,
  className,
}: {
  name: string;
  initials?: string;
  /** Role or title, shown in muted text. */
  note?: string;
  src?: string;
  size?: number;
  className?: string;
}) {
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-2", className)}>
      <Avatar name={name} initials={initials} src={src} size={size} />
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
