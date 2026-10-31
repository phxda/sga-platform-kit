"use client";

import { buttonClass } from "@/components/ui/button";

/** Opens the browser's print dialog; the print stylesheet leaves just the report. */
export function PrintButton() {
  return (
    <span className="print:hidden">
      <button
        type="button"
        onClick={() => window.print()}
        className={buttonClass("secondary", "sm")}
      >
        Print
      </button>
    </span>
  );
}
