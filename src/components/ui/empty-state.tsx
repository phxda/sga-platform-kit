import type { ReactNode } from "react";

/** One sentence on what will appear here, and the one action that fills it. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-8 sm:px-5">
      <h3 className="font-display text-lead font-semibold text-ink">{title}</h3>
      {children && (
        <p className="max-w-[68ch] text-body text-ink-muted">{children}</p>
      )}
      {action}
    </div>
  );
}
