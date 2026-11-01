import type { NextRequest } from "next/server";
import { downloadHeaders, safeFileName } from "@/server/exports/csv";
import { problem, requireMember } from "@/server/exports/http";
import { reportPdf } from "@/server/exports/pdf";
import { loadReport } from "@/server/exports/report-data";

// PDF summary of a report (task 7.3), from the same data as its CSV.
export async function GET(request: NextRequest) {
  if (!(await requireMember())) return problem(401, "Sign in to export.");
  const loaded = await loadReport(request.nextUrl.searchParams);
  if (!loaded.ok) return problem(loaded.status, loaded.message);
  const pdf = await reportPdf(loaded.doc);
  return new Response(new Uint8Array(pdf), {
    headers: downloadHeaders(
      `${safeFileName(loaded.doc.fileBase)}.pdf`,
      "application/pdf",
    ),
  });
}
