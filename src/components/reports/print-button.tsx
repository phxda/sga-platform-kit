"use client";

import { buttonClass } from "@/components/ui/button";

/** Opens the browser's print dialog; the print stylesheet leaves just the report. */
export function PrintButton({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span className="inline-flex print:hidden">
      <button
        type="button"
        onClick={() => window.print()}
        className={buttonClass("secondary", size)}
      >
        Print
      </button>
    </span>
  );
}
