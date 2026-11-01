// The Contacts and Departments page's own filters, read from its URL. Shared by the page and
// the CSV export, so an export holds exactly the rows the page shows.
import type { ParamsLike } from "@/lib/filters";
import { DEPARTMENT_KINDS, type DepartmentKind } from "@/lib/schemas/directory";

export type DirectoryFilters = {
  view: "people" | "organizations";
  q: string;
  kind: DepartmentKind | "";
  departmentId: string;
  subject: string;
  archived: boolean;
};

function one(params: ParamsLike, name: string): string {
  if (params instanceof URLSearchParams) return params.get(name) ?? "";
  const v = params[name];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export function parseDirectoryFilters(params: ParamsLike): DirectoryFilters {
  const kind = one(params, "kind");
  const dep = one(params, "department");
  return {
    view: one(params, "view") === "organizations" ? "organizations" : "people",
    q: one(params, "q").slice(0, 120),
    kind: (DEPARTMENT_KINDS as readonly string[]).includes(kind)
      ? (kind as DepartmentKind)
      : "",
    departmentId: /^[0-9a-f-]{36}$/i.test(dep) ? dep : "",
    subject: one(params, "subject").slice(0, 80),
    archived: one(params, "archived") === "1",
  };
}
