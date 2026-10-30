import { cx } from "@/lib/cx";

/** Placeholder block. Static, so reduced motion needs no special case. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("h-4 rounded-control bg-surface-sunken", className)}
    />
  );
}
