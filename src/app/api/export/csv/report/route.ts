import type { NextRequest } from "next/server";
import { csvResponse, safeFileName } from "@/server/exports/csv";
import { problem, requireMember } from "@/server/exports/http";
import { loadReport, reportCsv } from "@/server/exports/report-data";

// CSV of a report (task 7.3): the Organization, Senator, Committee or a custom report, built
// by the same functions as the report page.
export async function GET(request: NextRequest) {
  if (!(await requireMember())) return problem(401, "Sign in to export.");
  const loaded = await loadReport(request.nextUrl.searchParams);
  if (!loaded.ok) return problem(loaded.status, loaded.message);
  const { headers, rows } = reportCsv(loaded.doc);
  return csvResponse(`${safeFileName(loaded.doc.fileBase)}.csv`, headers, rows);
}
