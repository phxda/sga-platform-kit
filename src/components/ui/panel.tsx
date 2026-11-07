import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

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
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-3 sm:px-5">
      <h2 id={id} className="font-display text-lead font-semibold text-ink">
        {children}
      </h2>
      {aside && <div className="text-table text-ink-muted">{aside}</div>}
    </div>
  );
}
