// The URL params the Communications list adds to the shared filters (task 3.9): its own
// status and channel lists (the shared status filter belongs to initiatives), a text search
// and the page. Pure and client-safe. The shared filters are src/lib/filters.ts.

import { z } from "zod";
import { PAGE_SIZE, parsePage, type ParamsLike } from "@/lib/initiative-views";

export { PAGE_SIZE };

function get(params: ParamsLike, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return Array.isArray(value) ? value.join(",") : value;
}

function ids(params: ParamsLike, name: string): string[] {
  const value = get(params, name);
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((v) => v.trim())
        .filter((v) => z.guid().safeParse(v).success),
    ),
  ];
}

export type CommunicationParams = {
  /** Communication status ids (`commStatus`). */
  status: string[];
  channel: string[];
  q: string;
  page: number;
};

export function parseCommunicationParams(
  params: ParamsLike,
): CommunicationParams {
  return {
    status: ids(params, "commStatus"),
    channel: ids(params, "channel"),
    q: (get(params, "q") ?? "").trim().slice(0, 80),
    page: parsePage(params),
  };
}

/** Whether the list is narrowed by anything beyond the shared filters. */
export function hasCommunicationParams(p: CommunicationParams): boolean {
  return p.status.length > 0 || p.channel.length > 0 || p.q !== "";
}
