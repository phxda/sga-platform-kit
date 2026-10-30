// Custom field filters: part of the shared filter contract (ARCHITECTURE.md 7). In the URL
// each field is one `cf.<key>` param; in SQL the same object is p_filter for
// public.custom_fields_match / match_custom_fields. Parsing needs the definitions, because
// the field's type decides how its param reads.

import { z } from "zod";
import { fromIso, isValidYmd } from "@/lib/date-input";
import { FILTER_KIND } from "./engine";
import { activeDefs, CUSTOM_FIELD_LIMITS, type CustomFieldDef } from "./types";

export type CustomFieldFilter =
  | { op: "any"; values: string[] }
  | { op: "contains"; text: string }
  | { op: "range"; min: number | string | null; max: number | string | null }
  | { op: "is"; value: boolean };

/** Filters by field key. An absent key means no constraint on that field. */
export type CustomFieldFilters = Record<string, CustomFieldFilter>;

export const CUSTOM_FIELD_PARAM_PREFIX = "cf.";

const keySchema = z.string().regex(CUSTOM_FIELD_LIMITS.keyPattern);

/** What the server accepts from a client: the same shapes, checked again by key format. */
export const customFieldFiltersSchema = z.record(
  keySchema,
  z.discriminatedUnion("op", [
    z.object({
      op: z.literal("any"),
      values: z.array(z.string().max(100)).max(100),
    }),
    z.object({ op: z.literal("contains"), text: z.string().max(200) }),
    z.object({
      op: z.literal("range"),
      min: z.union([z.number(), z.iso.date(), z.null()]),
      max: z.union([z.number(), z.iso.date(), z.null()]),
    }),
    z.object({ op: z.literal("is"), value: z.boolean() }),
  ]),
);

function isDate(value: string): boolean {
  const ymd = fromIso(value);
  return !!ymd && isValidYmd(ymd);
}

function parseBound(def: CustomFieldDef, raw: string): number | string | null {
  const text = raw.trim();
  if (!text) return null;
  if (def.fieldType === "number") {
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  return isDate(text) ? text : null;
}

/** Reads one `cf.<key>` value for a field, or null when it says nothing usable. */
export function parseCustomFieldFilter(
  def: CustomFieldDef,
  raw: string,
): CustomFieldFilter | null {
  switch (FILTER_KIND[def.fieldType]) {
    case "any": {
      const values = raw
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      return values.length ? { op: "any", values } : null;
    }
    case "contains": {
      const text = raw.trim().slice(0, 200);
      return text ? { op: "contains", text } : null;
    }
    case "range": {
      const [from = "", to = ""] = raw.split("..");
      const min = parseBound(def, from);
      const max = parseBound(def, to);
      return min === null && max === null ? null : { op: "range", min, max };
    }
    case "is":
      return raw === "yes"
        ? { op: "is", value: true }
        : raw === "no"
          ? { op: "is", value: false }
          : null;
  }
}

/** The `cf.<key>` value for a filter. */
export function formatCustomFieldFilter(filter: CustomFieldFilter): string {
  switch (filter.op) {
    case "any":
      return filter.values.join(",");
    case "contains":
      return filter.text;
    case "range":
      return `${filter.min ?? ""}..${filter.max ?? ""}`;
    case "is":
      return filter.value ? "yes" : "no";
  }
}

type ParamsLike =
  URLSearchParams | Record<string, string | string[] | undefined>;

function getParam(params: ParamsLike, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return Array.isArray(value) ? value.join(",") : value;
}

/**
 * The custom field filters in a URL. Only active fields of the given definitions count;
 * params for unknown or archived fields are ignored.
 */
export function parseCustomFieldFilters(
  params: ParamsLike,
  defs: CustomFieldDef[],
): CustomFieldFilters {
  const filters: CustomFieldFilters = {};
  for (const def of activeDefs(defs)) {
    const raw = getParam(params, CUSTOM_FIELD_PARAM_PREFIX + def.key);
    if (raw === undefined) continue;
    const filter = parseCustomFieldFilter(def, raw);
    if (filter) filters[def.key] = filter;
  }
  return filters;
}

/**
 * Writes the filters into `params`, replacing every existing `cf.` param, and returns it.
 * Other params (the shared filters, view, sort) are left alone.
 */
export function writeCustomFieldFilters(
  params: URLSearchParams,
  filters: CustomFieldFilters,
): URLSearchParams {
  for (const name of [...params.keys()]) {
    if (name.startsWith(CUSTOM_FIELD_PARAM_PREFIX)) params.delete(name);
  }
  for (const [key, filter] of Object.entries(filters)) {
    params.set(
      CUSTOM_FIELD_PARAM_PREFIX + key,
      formatCustomFieldFilter(filter),
    );
  }
  return params;
}

export function hasCustomFieldFilters(filters: CustomFieldFilters): boolean {
  return Object.keys(filters).length > 0;
}
