// The shared filter contract, URL side (ARCHITECTURE.md 7). `parseFilters` reads the
// filters from a URL, `toSearchParams` writes them back; the views' own params (view,
// scope, sort, cols, page, metric, cf.<key>) are left alone. In SQL the same object is
// `p_filters jsonb` (see `filtersToJson`).

import { z } from "zod";
import type { Json } from "@/lib/database.types";
import { filtersSchema, type Filters } from "@/lib/schemas/filters";

export type { Filters } from "@/lib/schemas/filters";

export type ParamsLike =
  URLSearchParams | Record<string, string | string[] | undefined>;

/** Every id-list dimension, in URL order. */
export const FILTER_LISTS = [
  "committee",
  "member",
  "status",
  "outcome",
  "department",
  "contact",
] as const;
export type FilterList = (typeof FILTER_LISTS)[number];

/** The URL params the shared filters own. */
export const FILTER_PARAMS = ["from", "to", ...FILTER_LISTS] as const;

export const EMPTY_FILTERS: Filters = {
  committee: [],
  member: [],
  status: [],
  outcome: [],
  department: [],
  contact: [],
};

/** A page's search params as a query string, repeated ones joined with commas. */
export function queryOf(
  params: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

function get(params: ParamsLike, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return Array.isArray(value) ? value.join(",") : value;
}

/**
 * The filters in a URL. Anything unusable (a malformed date, an id that is not a uuid) is
 * dropped rather than failing the page, so a hand-edited link still opens.
 */
export function parseFilters(params: ParamsLike): Filters {
  const raw: Record<string, unknown> = {};
  for (const name of ["from", "to"] as const) {
    const value = get(params, name)?.trim();
    if (value && z.iso.date().safeParse(value).success) raw[name] = value;
  }
  for (const name of FILTER_LISTS) {
    const value = get(params, name);
    if (!value) continue;
    raw[name] = [
      ...new Set(
        value
          .split(",")
          .map((v) => v.trim())
          .filter((v) => z.guid().safeParse(v).success),
      ),
    ];
  }
  return filtersSchema.parse(raw);
}

/** Writes the filters into `into` (replacing the shared params) and returns it. */
export function toSearchParams(
  filters: Filters,
  into: URLSearchParams = new URLSearchParams(),
): URLSearchParams {
  for (const name of FILTER_PARAMS) into.delete(name);
  if (filters.from) into.set("from", filters.from);
  if (filters.to) into.set("to", filters.to);
  for (const name of FILTER_LISTS) {
    if (filters[name].length) into.set(name, filters[name].join(","));
  }
  return into;
}

/** The object SQL functions take as `p_filters`. */
export function filtersToJson(filters: Filters): { [key: string]: Json } {
  const json: { [key: string]: Json } = {};
  if (filters.from) json.from = filters.from;
  if (filters.to) json.to = filters.to;
  for (const name of FILTER_LISTS) {
    if (filters[name].length) json[name] = filters[name];
  }
  return json;
}

/** Whether any shared filter is set (the period counts only when the person changed it). */
export function hasFilters(filters: Filters): boolean {
  return (
    Boolean(filters.from || filters.to) ||
    FILTER_LISTS.some((name) => filters[name].length > 0)
  );
}

/** How many dimensions are narrowing the list (a range counts once). */
export function filterCount(filters: Filters): number {
  return (
    (filters.from || filters.to ? 1 : 0) +
    FILTER_LISTS.filter((name) => filters[name].length > 0).length
  );
}
