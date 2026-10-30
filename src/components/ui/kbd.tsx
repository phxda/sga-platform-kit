import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Shortcut hint. Hidden on phones, where there is no keyboard. */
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
