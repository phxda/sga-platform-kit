import "server-only";
import { PrintButton } from "@/components/reports/print-button";
import { ReportTabs } from "@/components/reports/report-tabs";
import { REPORT_ENTITIES, type ReportEntity } from "@/lib/report-builder";
import {
  defaultDefinition,
  type ReportDefinition,
} from "@/lib/schemas/report-definition";
import { toPreview } from "@/lib/report-preview";
import {
  getBuilderContext,
  parseDefinition,
  runReport,
  type SavedReport,
} from "@/server/queries/report-builder";
import { ReportBuilder } from "./builder";
import { SavedReportList } from "./saved-list";

/**
 * The Custom tab of Reports and Analytics (task 7.2): a new report, or a saved one reopened.
 * The first preview is computed here, so the page opens with the report already drawn.
 */
export async function BuilderPage({ saved }: { saved?: SavedReport }) {
  const context = await getBuilderContext();

  let definition: ReportDefinition = defaultDefinition("initiatives");
  let notice: string | undefined;
  if (saved) {
    // A saved definition is validated again on every open and every run: a custom field
    // may have been archived, or a value removed, since it was saved.
    const parsed = await parseDefinition(saved.definition);
    if (parsed.ok) definition = parsed.definition;
    else {
      const raw = saved.definition as { entity?: unknown } | null;
      const entity = REPORT_ENTITIES.find((e) => e === raw?.entity) as
        ReportEntity | undefined;
      definition = defaultDefinition(entity ?? "initiatives");
      notice = `This report could not be opened as it was saved: ${parsed.error.message} It opens as the default ${entity ?? "initiatives"} report instead; save changes to replace it.`;
    }
  }

  const outcome = await runReport(definition);
  const initialResult = outcome.ok
    ? { ok: true as const, result: toPreview(outcome.result) }
    : { ok: false as const, message: outcome.error.message };

  return (
    <div className="flex max-w-[90rem] flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h1 className="font-display text-title font-extrabold tracking-[-0.015em] text-ink">
            Reports and Analytics
          </h1>
          <PrintButton />
        </div>
        <ReportTabs current="custom" />
      </header>

      <ReportBuilder
        key={saved?.id ?? "new"}
        initialDefinition={definition}
        initialResult={initialResult}
        report={
          saved
            ? {
                id: saved.id,
                name: saved.name,
                ownerId: saved.ownerId,
                ownerName: saved.ownerName,
              }
            : null
        }
        notice={notice}
        sources={context.sources}
        filterOptions={context.filterOptions}
        defs={context.defs}
        members={context.members}
        defaultPeriod={context.defaultPeriod}
        initiativeStatusKinds={context.initiativeStatusKinds}
        communicationStatusKinds={context.communicationStatusKinds}
        memberId={context.memberId}
      />

      <SavedReportList reports={context.saved} currentId={saved?.id} />
    </div>
  );
}
