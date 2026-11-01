import type { ReactNode } from "react";
import { buttonClass, type ButtonVariant } from "@/components/ui/button";

/**
 * A download button (task 7.3). A plain link to an /api/export route with the `download`
 * attribute, so it works before the page has hydrated and needs no script. The route reads
 * with the signed-in member's session, so the file holds only what that member may see.
 * Hidden on paper.
 */
export function ExportLink({
  href,
  children = "Export CSV",
  variant = "secondary",
  size = "md",
  ...rest
}: {
  href: string;
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  "data-testid"?: string;
}) {
  return (
    <a
      href={href}
      download
      className={`${buttonClass(variant, size)} print:hidden`}
      {...rest}
    >
      {children}
    </a>
  );
}

/** `/api/export/csv/<kind>` with the page's own query string. */
export function csvHref(kind: string, query: string): string {
  return query ? `/api/export/csv/${kind}?${query}` : `/api/export/csv/${kind}`;
}
