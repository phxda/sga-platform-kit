import type { NextRequest } from "next/server";
import { csvResponse } from "@/server/exports/csv";
import { problem, requireMember } from "@/server/exports/http";
import { FINANCE_FORBIDDEN, hasFinanceAccess } from "@/server/finance-access";
import { isListKind, listCsv } from "@/server/exports/lists";

// CSV of a list page (task 7.3): the same URL parameters as the page, the same query, the
// caller's own session, so the file holds the rows the page shows and nothing row security
// would hide.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind } = await params;
  if (!isListKind(kind)) return problem(404, "There is no such export.");
  if (!(await requireMember())) return problem(401, "Sign in to export.");
  if (kind === "finance" && !(await hasFinanceAccess()))
    return problem(403, FINANCE_FORBIDDEN);
  try {
    const table = await listCsv(kind, request.nextUrl.searchParams);
    return csvResponse(table.fileName, table.headers, table.rows);
  } catch {
    return problem(500, "The export could not be made.");
  }
}
