"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FilterBar } from "@/components/filters/filter-bar";
import { Panel, PanelHeading } from "@/components/ui/panel";
import type { CommStatusKind } from "@/lib/communications";
import {
  parseCustomFieldFilters,
  writeCustomFieldFilters,
} from "@/lib/custom-fields/filters";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { formatDate, todayIso } from "@/lib/dates";
import { filtersToJson, parseFilters, toSearchParams } from "@/lib/filters";
import {
  ENTITY_CUSTOM_FIELDS,
  ENTITY_FILTER_HELP,
  ENTITY_LABELS,
  fieldsFor,
  type OptionSources,
  type ReportEntity,
} from "@/lib/report-builder";
import {
  normalize,
  switchEntity,
  switchMode,
} from "@/lib/report-definition-edit";
import {
  reportDefinitionSchema,
  type ReportDefinition,
} from "@/lib/schemas/report-definition";
import type { StatusKind } from "@/lib/status-kinds";
import type { FilterBarOptions } from "@/components/filters/filter-bar";
import type { PreviewResult } from "@/lib/report-preview";
import { previewReport } from "@/server/actions/report-builder";
import { BuilderControls } from "./controls";
import { ExportLink } from "@/components/exports/export-link";
import { ReportPreview, type StatusMaps } from "./preview";

/** The export URL's query for the definition on screen (saved or not). */
function customExportQuery(definition: unknown, name: string): string {
  return new URLSearchParams({
    report: "custom",
    definition: JSON.stringify(definition),
    name,
  }).toString();
}
import { SavedReportActions, type OpenReport } from "./saved-actions";

/** How long the builder waits after the last change before it asks for a preview. */
export const PREVIEW_DEBOUNCE_MS = 350;

export type BuilderProps = {
  initialDefinition: ReportDefinition;
  initialResult:
    { ok: true; result: PreviewResult } | { ok: false; message: string };
  report: OpenReport | null;
  /** Shown above the builder: why a saved definition could not be opened as saved. */
  notice?: string;
  sources: OptionSources;
  filterOptions: FilterBarOptions;
  defs: CustomFieldDef[];
  members: MemberChoice[];
  defaultPeriod: { from: string; to: string };
  initiativeStatusKinds: Record<string, StatusKind>;
  communicationStatusKinds: Record<string, CommStatusKind>;
  memberId: string | null;
};

/** The definition's filters as the filter bar's search string. */
function queryOf(d: ReportDefinition): string {
  const params = toSearchParams(
    parseFilters(
      Object.fromEntries(
        Object.entries(d.filters ?? {}).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.join(",") : v,
        ]),
      ),
    ),
  );
  writeCustomFieldFilters(params, d.custom ?? {});
  return params.toString();
}

export function ReportBuilder(props: BuilderProps) {
  const {
    defs,
    sources,
    report,
    initiativeStatusKinds,
    communicationStatusKinds,
  } = props;
  const [definition, setDefinition] = useState(props.initialDefinition);
  // The preview on screen, and the definition (as JSON) it answers.
  const [answered, setAnswered] = useState({
    key: JSON.stringify(props.initialDefinition),
    result: props.initialResult,
  });
  const [savedKey, setSavedKey] = useState(
    JSON.stringify(props.initialDefinition),
  );

  const fields = useMemo(
    () => fieldsFor(definition.entity, defs),
    [definition.entity, defs],
  );
  const cfEntity = ENTITY_CUSTOM_FIELDS[definition.entity];
  const entityDefs = useMemo(
    () => (cfEntity ? defs.filter((d) => d.entity === cfEntity) : []),
    [cfEntity, defs],
  );
  const statuses: StatusMaps = useMemo(
    () => ({
      initiative: new Map(Object.entries(initiativeStatusKinds)),
      communication: new Map(Object.entries(communicationStatusKinds)),
    }),
    [initiativeStatusKinds, communicationStatusKinds],
  );

  const key = JSON.stringify(definition);
  const validation = useMemo(
    () => reportDefinitionSchema(defs).safeParse(definition),
    [defs, definition],
  );
  const problem = validation.success
    ? null
    : (validation.error.issues[0]?.message ?? "Finish the report's choices.");

  // Live preview: debounced, run on the server under the member's session. Only the answer
  // to the latest request is shown; until it arrives the preview says it is updating.
  const request = useRef(0);
  const result = answered.result;
  const pending = validation.success && answered.key !== key;
  useEffect(() => {
    if (!validation.success || answered.key === key) return;
    const id = ++request.current;
    const sent = validation.data;
    const timer = setTimeout(async () => {
      let next: BuilderProps["initialResult"];
      try {
        const answer = await previewReport(sent);
        next = answer.ok
          ? { ok: true, result: answer.data }
          : { ok: false, message: answer.error.message };
      } catch {
        next = {
          ok: false,
          message:
            "The preview could not be loaded. Check your connection and try again.",
        };
      }
      if (id === request.current) setAnswered({ key, result: next });
    }, PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key, validation, answered.key]);

  function change(next: ReportDefinition) {
    setDefinition(normalize(next, defs));
  }

  // Filters live in the definition; the filter bar edits them as a search string.
  const query = queryOf(definition);
  const filters = parseFilters(new URLSearchParams(query));
  function applyFilters(edit: (params: URLSearchParams) => void) {
    setDefinition((current) => {
      const params = new URLSearchParams(queryOf(current));
      edit(params);
      const parsed = filtersToJson(parseFilters(params));
      const custom = cfEntity
        ? parseCustomFieldFilters(
            params,
            defs.filter((d) => d.entity === cfEntity),
          )
        : {};
      const next: ReportDefinition = { ...current };
      if (Object.keys(parsed).length)
        next.filters = parsed as ReportDefinition["filters"];
      else delete next.filters;
      if (Object.keys(custom).length) next.custom = custom;
      else delete next.custom;
      return normalize(next, defs);
    });
  }

  const shownResult = result.ok ? result.result : null;
  const period = shownResult?.period ?? {
    from: filters.from ?? props.defaultPeriod.from,
    to: filters.to ?? props.defaultPeriod.to,
  };
  const title =
    report?.name ?? `Custom report: ${ENTITY_LABELS[definition.entity].plural}`;
  const dirty = key !== savedKey;

  return (
    <div className="flex flex-col gap-5">
      {props.notice && (
        <p
          role="status"
          className="max-w-[68ch] rounded-control border border-line-strong bg-surface-sunken px-3 py-2 text-table text-ink print:hidden"
        >
          {props.notice}
        </p>
      )}

      {validation.success && (
        <div className="flex flex-wrap gap-2 print:hidden">
          <ExportLink
            href={`/api/export/csv/report?${customExportQuery(validation.data, title)}`}
            data-testid="export-csv"
          >
            Export CSV
          </ExportLink>
          <ExportLink
            href={`/api/export/pdf/report?${customExportQuery(validation.data, title)}`}
            data-testid="export-pdf"
          >
            Download PDF
          </ExportLink>
        </div>
      )}

      <div className="flex flex-col gap-3 print:hidden">
        <FilterBar
          query={query}
          filters={filters}
          period={period}
          options={props.filterOptions}
          onApply={applyFilters}
          periodHelp={ENTITY_FILTER_HELP[definition.entity]}
          notApplicable={
            definition.entity === "tasks"
              ? {
                  status: "Task reports do not use initiative status.",
                  outcome: "Task reports do not use initiative outcome.",
                }
              : {}
          }
          custom={
            cfEntity
              ? {
                  defs: entityDefs,
                  value: definition.custom ?? {},
                  members: props.members,
                }
              : undefined
          }
        />
        <p className="max-w-[68ch] text-caption text-ink-muted">
          {ENTITY_FILTER_HELP[definition.entity]}
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)]">
        <Panel aria-labelledby="builder-heading" className="print:hidden">
          <PanelHeading id="builder-heading">Build</PanelHeading>
          <div className="px-4 py-4 sm:px-5">
            <BuilderControls
              definition={definition}
              fields={fields}
              sources={sources}
              onEntityChange={(entity: ReportEntity) =>
                change(switchEntity(definition, entity))
              }
              onModeChange={(mode) =>
                change(switchMode(definition, mode, defs))
              }
              onChange={(patch) => change({ ...definition, ...patch })}
            />
          </div>
        </Panel>

        <Panel
          aria-labelledby="preview-heading"
          className="min-w-0 print:border-0"
        >
          <PanelHeading
            id="preview-heading"
            aside={
              <span className="tabular-nums">
                {formatDate(period.from)} to {formatDate(period.to)}
              </span>
            }
          >
            {title}
          </PanelHeading>
          <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
              <SavedReportActions
                report={report}
                definition={validation.success ? validation.data : null}
                dirty={dirty}
                memberId={props.memberId}
                onSaved={() => setSavedKey(key)}
              />
              <span
                role="status"
                aria-live="polite"
                className="text-caption text-ink-muted"
              >
                {pending ? "Updating preview" : ""}
              </span>
            </div>
            <p
              className="hidden text-table print:block"
              data-testid="print-header"
            >
              Printed {formatDate(todayIso())}.
            </p>
            <section
              aria-label="Preview"
              aria-busy={pending}
              data-testid="report-preview"
              className={pending ? "opacity-70 transition-opacity" : undefined}
            >
              {problem && (
                <p
                  className="mb-3 text-table text-ink"
                  data-testid="report-problem"
                >
                  {problem} The preview shows the report before this change.
                </p>
              )}
              {result.ok ? (
                <div className={problem ? "opacity-60" : undefined}>
                  <ReportPreview
                    result={result.result}
                    title={title}
                    fields={fieldsFor(result.result.entity, defs)}
                    statuses={statuses}
                    display={definition.display ?? { kind: "table" }}
                  />
                </div>
              ) : (
                <p className="text-table text-ink-danger">{result.message}</p>
              )}
            </section>
          </div>
        </Panel>
      </div>
    </div>
  );
}
