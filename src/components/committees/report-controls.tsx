import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { Panel, PanelHeading } from "@/components/ui/panel";

/**
 * Period picker and the Generate button, for the committee's leads and Leadership. The
 * report is computed only when asked for (the button), never on opening the tab.
 */
export function ReportControls({
  picker,
  generateHref,
  generated,
}: {
  picker: ReactNode;
  generateHref: string;
  generated: boolean;
}) {
  return (
    <Panel aria-labelledby="committee-report-controls">
      <PanelHeading id="committee-report-controls">
        Committee report
      </PanelHeading>
      <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
        <p className="text-table text-ink-muted">
          Choose a period, then generate the report for this committee.
        </p>
        {picker}
        <div>
          <Link href={generateHref} className={buttonClass("primary")}>
            {generated ? "Regenerate report" : "Generate report"}
          </Link>
        </div>
      </div>
    </Panel>
  );
}
