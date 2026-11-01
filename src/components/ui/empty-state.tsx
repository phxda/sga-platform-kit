import type { ReactNode } from "react";

/**
 * One sentence on what will appear here, and the one action that fills it. It sits inside a
 * panel under the panel's own heading, so it is set like the prototype's empty notes: a short
 * line in body weight, the explanation in muted table text, then the action.
 */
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
    <div className="flex flex-col items-start gap-1 px-4 py-4 sm:px-5">
      <h3 className="text-body font-semibold text-ink">{title}</h3>
      {children && (
        <p className="max-w-[68ch] text-table text-ink-muted">{children}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
