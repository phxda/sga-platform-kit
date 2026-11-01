import type { NextRequest } from "next/server";
import { downloadHeaders } from "@/server/exports/csv";
import { problem, requireMember } from "@/server/exports/http";
import { loadInitiativeDoc } from "@/server/exports/initiative-data";
import { initiativePdf } from "@/server/exports/pdf";

// The initiative's handoff PDF (task 7.3): history, updates, communications, decisions,
// outcome, lessons learned and handoff notes, read under the caller's session.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ ref: string }> },
) {
  const { ref } = await params;
  if (!/^INI-\d{4,}$/i.test(ref)) return problem(404, "Initiative not found.");
  if (!(await requireMember())) return problem(401, "Sign in to export.");
  const doc = await loadInitiativeDoc(ref);
  if (!doc) return problem(404, "Initiative not found.");
  const pdf = await initiativePdf(doc);
  return new Response(new Uint8Array(pdf), {
    headers: downloadHeaders(`${doc.ref}.pdf`, "application/pdf"),
  });
}
