"use client";

import { CheckIcon, CopyIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/lib/cx";

/** Record ID such as INI-0042 in Plex Mono, optionally linked and copyable. */
export function RecordRef({
  id,
  href,
  copyable = false,
  className,
}: {
  id: string;
  href?: string;
  copyable?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const textClass =
    "font-mono text-table font-medium tracking-tight tabular-nums";

  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (insecure context): nothing to confirm.
    }
  }

  return (
    <span className={cx("inline-flex items-center gap-1", className)}>
      {href ? (
        <Link
          href={href}
          className={cx(
            textClass,
            "rounded-control text-ink-link hover:underline",
          )}
        >
          {id}
        </Link>
      ) : (
        <span className={cx(textClass, "text-ink-muted")}>{id}</span>
      )}
      {copyable && (
        <button
          type="button"
          onClick={copy}
          className="inline-flex size-6 items-center justify-center rounded-control text-ink-subtle transition-colors hover:bg-surface-hover hover:text-ink"
          aria-label={copied ? `Copied ${id}` : `Copy ${id}`}
        >
          {copied ? (
            <CheckIcon aria-hidden="true" />
          ) : (
            <CopyIcon aria-hidden="true" />
          )}
          <span role="status" className="sr-only">
            {copied ? "Copied" : ""}
          </span>
        </button>
      )}
    </span>
  );
}
