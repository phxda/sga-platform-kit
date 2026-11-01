import Link from "next/link";
import { Fragment } from "react";

export type Crumb = { label: string; href?: string };

/**
 * The trail above a page title, as on the initiative prototype: "Initiatives / INI-0042".
 * Earlier steps are quiet links; the last is the page itself.
 */
export function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-3 flex min-w-0 flex-wrap items-baseline text-table text-ink-muted"
    >
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <Fragment key={`${index}-${item.label}`}>
            {index > 0 && (
              <span aria-hidden="true" className="mx-2">
                /
              </span>
            )}
            {item.href && !last ? (
              <Link href={item.href} className="hover:text-ink hover:underline">
                {item.label}
              </Link>
            ) : (
              <span
                aria-current={last ? "page" : undefined}
                className="min-w-0 [overflow-wrap:anywhere]"
              >
                {item.label}
              </span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
