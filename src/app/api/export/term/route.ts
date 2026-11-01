import { downloadHeaders } from "@/server/exports/csv";
import { problem, requireMember } from "@/server/exports/http";
import { termExportStream } from "@/server/exports/term";
import { createClient } from "@/lib/supabase/server";
import { todayIso } from "@/lib/dates";

// The end-of-term export (task 7.3): Leadership only. The database gate refuses everyone else
// (42501), the route turns that into a 403, and every file is read under the caller's own
// session, so row security still bounds what goes in.
export async function GET() {
  if (!(await requireMember())) return problem(401, "Sign in to export.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("term_export_gate");
  if (error) {
    return error.code === "42501"
      ? problem(403, "The end-of-term export is for Leadership.")
      : problem(500, "The export could not be made.");
  }
  return new Response(termExportStream(supabase), {
    headers: downloadHeaders(
      `sga-end-of-term-export-${todayIso()}.zip`,
      "application/zip",
    ),
  });
}
