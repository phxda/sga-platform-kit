import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { PALETTE_GROUP_LIMIT } from "@/lib/search";
import { searchAll } from "@/server/queries/search";

// The command palette's search (task 4.2). The proxy has already required a signed-in
// visitor; the database call runs under their session, so a deactivated member finds nothing.
const paramsSchema = z.object({
  q: z.string().max(120),
  limit: z.coerce.number().int().min(1).max(25).default(PALETTE_GROUP_LIMIT),
});

export async function GET(request: NextRequest) {
  const parsed = paramsSchema.safeParse({
    q: request.nextUrl.searchParams.get("q") ?? "",
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid search" }, { status: 400 });
  }
  try {
    const results = await searchAll(parsed.data.q, {
      limit: parsed.data.limit,
    });
    return NextResponse.json(
      { results },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
