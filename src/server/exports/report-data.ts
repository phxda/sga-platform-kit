import "server-only";
import { formatDate, todayIso } from "@/lib/dates";
import { parseFilters } from "@/lib/filters";
import { ACTIVITY_ROWS, GOAL_ROWS, formatProgress } from "@/lib/committees";
import {
  formatDays,
  ORGANIZATION_ROWS,
  parseReportType,
  reportTitle,
} from "@/lib/reports";
import {
  BUCKET_LABELS,
  ENTITY_LABELS,
  fieldsFor,
  findField,
  formatValue,
  measureLabel,
  type FieldKind,
  type MeasureFn,
} from "@/lib/report-builder";
import { PERIOD_ROWS, WORKLOAD_ROWS } from "@/lib/senator-report";
import { DEFAULT_STATUS_LABEL, STATUS_KINDS } from "@/lib/status-kinds";
import type { CsvValue } from "@/server/exports/csv";
import { getConfigList } from "@/server/queries/config-lists";
import { resolvePeriod } from "@/server/queries/filters";
import { getInitiativeListOptions } from "@/server/queries/initiative-list";
import { can } from "@/lib/permissions";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import {
  getCommitteeReportMetrics,
  getMetrics,
  getSenatorReportMetrics,
} from "@/server/queries/metrics";
import {
  customFieldDefsFor,
  getSavedReport,
  runReport,
} from "@/server/queries/report-builder";
import { z } from "zod";

// One description of a report for both of its files (task 7.3): the CSV flattens the sections
// into rows, the PDF prints them as tables. Every number is a row of the same metric
// functions (or the same run_report call) the report page reads, under the caller's
// session, so a file always agrees with the screen it was exported from. Reports are for
// people, so dates are American here (src/lib/dates.ts).

export type ReportSection = {
  heading: string;
  headers: string[];
  /** Cells as text; numbers keep their number so a spreadsheet can add them. */
  rows: CsvValue[][];
  /** Which columns are numbers (right-aligned in the PDF). */
  numeric?: number[];
};

export type ReportDoc = {
  title: string;
  /** One line under the title: the period, the scope. */
  subtitle: string;
  fileBase: string;
  sections: ReportSection[];
};

export type ReportLoad =
  | { ok: true; doc: ReportDoc }
  | { ok: false; status: 400 | 403 | 404 | 500; message: string };

const guid = z.guid();

function periodLine(period: { from: string; to: string }): string {
  return `${formatDate(period.from)} to ${formatDate(period.to)}`;
}

function fileBase(title: string): string {
  return `${title}-${todayIso()}`;
}

/** Loads the report named by the export's URL: ?report=organization|senator|committee|custom. */
export async function loadReport(params: URLSearchParams): Promise<ReportLoad> {
  const kind = params.get("report");
  try {
    if (kind === "custom") return await customReport(params);
    const type = parseReportType(kind ?? undefined);
    const filters = parseFilters(params);
    const period = await resolvePeriod(filters);
    if (type === "organization") {
      // The Organization report is the Reports tab's (Leadership, D4); the metrics function
      // itself has no capability check, so the export checks it here as the page does.
      if (!can(await getMyAccess(), "reports_tab"))
        return {
          ok: false,
          status: 403,
          message: "The Organization report is for Leadership.",
        };
      return { ok: true, doc: await organization(filters, period) };
    }
    const subject = params.get("subject") ?? "";
    if (!guid.safeParse(subject).success)
      return {
        ok: false,
        status: 400,
        message: "Choose who the report is for.",
      };
    return type === "senator"
      ? await senator(subject, filters, period)
      : await committee(subject, filters, period);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "42501")
      return {
        ok: false,
        status: 403,
        message: "You do not have access to this report.",
      };
    return {
      ok: false,
      status: 500,
      message: "The report could not be built.",
    };
  }
}

type Filters = ReturnType<typeof parseFilters>;
type Period = { from: string; to: string };

async function organization(
  filters: Filters,
  period: Period,
): Promise<ReportDoc> {
  const [metrics, options, categories] = await Promise.all([
    getMetrics({ filters }),
    getInitiativeListOptions(),
    getConfigList("categories", true),
  ]);
  const scalar = (key: keyof typeof metrics.scalars) =>
    metrics.scalars[key]?.value ?? 0;
  const group = (key: string) =>
    (
      metrics.groups as Record<string, Record<string, { value: number | null }>>
    )[key] ?? {};
  const val = (key: string, id: string) => group(key)[id]?.value ?? 0;
  const avg = metrics.scalars.avg_days_to_close?.value ?? null;
  const avgByKind = group("avg_days_to_close_by_kind");
  const kindLabel = (kind: string) =>
    DEFAULT_STATUS_LABEL[kind as keyof typeof DEFAULT_STATUS_LABEL] ?? kind;
  return {
    title: reportTitle("organization", null),
    subtitle: periodLine(period),
    fileBase: fileBase("organization-report"),
    sections: [
      {
        heading: "Summary",
        headers: ["Measure", "Value"],
        numeric: [1],
        rows: [
          ...ORGANIZATION_ROWS.map((r) => [r.label, scalar(r.key)]),
          ["Average time from start to close", formatDays(avg)],
        ],
      },
      {
        heading: "Portfolio by status",
        headers: ["Status", "Initiatives"],
        numeric: [1],
        rows: options.statuses
          .filter((s) => !s.isArchived || val("status_distribution", s.id) > 0)
          .map((s) => [s.label, val("status_distribution", s.id)]),
      },
      {
        heading: "Portfolio by kind of status",
        headers: ["Kind", "Initiatives"],
        numeric: [1],
        rows: STATUS_KINDS.map((k) => [
          kindLabel(k),
          val("kind_distribution", k),
        ]),
      },
      {
        heading: "Closed in the period",
        headers: ["Result", "Initiatives", "Average days to close"],
        numeric: [1],
        rows: (["done", "discontinued"] as const).map((k) => [
          kindLabel(k),
          val("closed_by_kind", k),
          formatDays(avgByKind[k]?.value ?? null),
        ]),
      },
      {
        heading: "Outcomes",
        headers: ["Outcome", "Initiatives"],
        numeric: [1],
        rows: options.outcomes.map((o) => [
          o.label,
          val("outcome_distribution", o.id),
        ]),
      },
      {
        heading: "By committee",
        headers: ["Committee", "Initiatives"],
        numeric: [1],
        rows: options.committees.map((c) => [
          c.name,
          val("by_committee", c.id),
        ]),
      },
      {
        heading: "By policy area",
        headers: ["Policy area", "Initiatives"],
        numeric: [1],
        rows: categories
          .filter((c) => !c.isArchived || val("by_category", c.id) > 0)
          .map((c) => [c.label, val("by_category", c.id)]),
      },
    ],
  };
}

async function senator(
  subject: string,
  filters: Filters,
  period: Period,
): Promise<ReportLoad> {
  const members = await getMemberDirectory();
  const member = members.find((m) => m.id === subject);
  if (!member)
    return { ok: false, status: 404, message: "That Senator was not found." };
  const metrics = await getSenatorReportMetrics({
    memberId: subject,
    filters: { ...filters, member: [] },
  });
  const value = (key: string) =>
    (metrics.scalars as Record<string, { value: number | null } | undefined>)[
      key
    ]?.value ?? 0;
  const title = reportTitle("senator", member.name);
  return {
    ok: true,
    doc: {
      title,
      subtitle: periodLine(period),
      fileBase: fileBase(`senator-report-${member.name}`),
      sections: [
        {
          heading: "Activity in the period",
          headers: ["Measure", "Value"],
          numeric: [1],
          rows: PERIOD_ROWS.map((r) => [r.label, value(r.key)]),
        },
        {
          heading: "Open now",
          headers: ["Measure", "Value"],
          numeric: [1],
          rows: WORKLOAD_ROWS.map((r) => [r.label, value(r.key)]),
        },
      ],
    },
  };
}

async function committee(
  subject: string,
  filters: Filters,
  period: Period,
): Promise<ReportLoad> {
  const options = await getInitiativeListOptions();
  const found = options.committees.find((c) => c.id === subject);
  if (!found)
    return { ok: false, status: 404, message: "That committee was not found." };
  const metrics = await getCommitteeReportMetrics({
    committeeId: subject,
    filters: { ...filters, committee: [] },
  });
  const scalars = metrics.scalars as Record<
    string,
    { value: number | null } | undefined
  >;
  const value = (key: string) => scalars[key]?.value ?? 0;
  return {
    ok: true,
    doc: {
      title: reportTitle("committee", found.name),
      subtitle: periodLine(period),
      fileBase: fileBase(`committee-report-${found.name}`),
      sections: [
        {
          heading: "Activity",
          headers: ["Measure", "Value"],
          numeric: [1],
          rows: ACTIVITY_ROWS.map((r) => [r.label, value(r.key)]),
        },
        {
          heading: "Progress against the committee's goals",
          headers: ["Measure", "Value"],
          numeric: [1],
          rows: [
            ...GOAL_ROWS.map((r) => [r.label, value(r.key)]),
            [
              "Initiatives done against the committee's goals",
              formatProgress(scalars.goals_progress?.value ?? null),
            ],
          ],
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------------
// Custom reports (task 7.2): the same run_report call the builder's preview makes.
// ---------------------------------------------------------------------------------

async function customReport(params: URLSearchParams): Promise<ReportLoad> {
  let name = "Custom report";
  let input: unknown;
  const saved = params.get("saved");
  if (saved) {
    if (!guid.safeParse(saved).success)
      return {
        ok: false,
        status: 400,
        message: "That saved report id is not valid.",
      };
    const row = await getSavedReport(saved);
    if (!row)
      return {
        ok: false,
        status: 404,
        message: "That saved report was not found.",
      };
    name = row.name;
    input = row.definition;
  } else {
    const raw = params.get("definition");
    if (!raw || raw.length > 20_000)
      return {
        ok: false,
        status: 400,
        message: "No report definition was given.",
      };
    try {
      input = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        status: 400,
        message: "The report definition is not valid JSON.",
      };
    }
    name = params.get("name")?.slice(0, 80) || name;
  }
  const outcome = await runReport(input);
  if (!outcome.ok) {
    const forbidden = outcome.error.code === "forbidden";
    return {
      ok: false,
      status: forbidden ? 403 : 400,
      message: outcome.error.message,
    };
  }
  const result = outcome.result;
  const defs = await customFieldDefsFor(result.entity);
  const fields = fieldsFor(result.entity, defs);
  const labelOf = (column: (typeof result.columns)[number]) => {
    if (column.kind === "measure")
      return measureLabel(
        { fn: column.fn as MeasureFn, field: column.field },
        result.entity,
        fields,
      );
    const label = findField(fields, column.key)?.label ?? column.key;
    return column.bucket && column.bucket !== "day"
      ? `${label} (${BUCKET_LABELS[column.bucket]})`
      : label;
  };
  const rows = result.rows.map((row) =>
    result.columns.map((column, i): CsvValue => {
      const value = row.v[i];
      if (value === null || value === undefined || value === "") return "";
      const numeric =
        column.kind === "measure" ||
        column.kind === "number" ||
        column.kind === "count";
      if (numeric && typeof value === "number") return value;
      return formatValue(
        value,
        column.kind === "measure" ? "measure" : (column.kind as FieldKind),
        {
          field: findField(fields, column.field ?? column.key),
          bucket: column.bucket ?? null,
          fieldKind:
            column.fn === "count" ? "count" : (column.fieldKind as FieldKind),
        },
      );
    }),
  );
  const noun = ENTITY_LABELS[result.entity].plural.toLowerCase();
  const shown =
    result.total > result.rows.length
      ? `first ${result.rows.length} of ${result.total} ${noun}`
      : `${result.total} ${noun}`;
  return {
    ok: true,
    doc: {
      title: name,
      subtitle: `${periodLine(result.period)}. ${shown[0]!.toUpperCase()}${shown.slice(1)}.`,
      fileBase: fileBase(name),
      sections: [
        {
          heading: ENTITY_LABELS[result.entity].plural,
          headers: result.columns.map(labelOf),
          rows,
          numeric: result.columns.flatMap((c, i) =>
            c.kind === "measure" || c.kind === "number" || c.kind === "count"
              ? [i]
              : [],
          ),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------------
// CSV: the sections flattened. A standard report is Section, Measure, Value rows; a custom
// report is its own table.
// ---------------------------------------------------------------------------------

export function reportCsv(doc: ReportDoc): {
  headers: string[];
  rows: CsvValue[][];
} {
  if (doc.sections.length === 1)
    return { headers: doc.sections[0]!.headers, rows: doc.sections[0]!.rows };
  const width = Math.max(...doc.sections.map((s) => s.headers.length));
  return {
    headers: [
      "Section",
      ...Array.from({ length: width }, (_, i) =>
        i === 0 ? "Item" : i === 1 ? "Value" : `Value ${i + 1}`,
      ),
    ],
    rows: doc.sections.flatMap((s) => s.rows.map((r) => [s.heading, ...r])),
  };
}
