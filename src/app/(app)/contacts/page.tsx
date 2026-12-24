import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import {
  ContactsTable,
  DepartmentsTable,
} from "@/components/directory/directory-tables";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass } from "@/components/ui/field-styles";
import { Panel } from "@/components/ui/panel";
import { cx } from "@/lib/cx";
import { memberNames } from "@/lib/custom-fields/engine";
import { can } from "@/lib/permissions";
import { parseDirectoryFilters } from "@/lib/directory-filters";
import {
  DEPARTMENT_KIND_LABELS,
  DEPARTMENT_KINDS,
} from "@/lib/schemas/directory";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import {
  getDirectoryOptions,
  listContacts,
  listDepartments,
} from "@/server/queries/directory";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = {
  title: "Contacts and Departments · SGA Platform",
};

type SearchParams = Record<string, string | string[] | undefined>;

/** The page's filters as the export's query string. */
function exportQuery(f: ReturnType<typeof parseDirectoryFilters>): string {
  const query = new URLSearchParams();
  if (f.q) query.set("q", f.q);
  if (f.kind) query.set("kind", f.kind);
  if (f.departmentId) query.set("department", f.departmentId);
  if (f.subject) query.set("subject", f.subject);
  if (f.archived) query.set("archived", "1");
  return query.toString();
}

const selectClass = cx(inputClass, "h-10 w-auto min-w-40");

async function Directory({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const f = parseDirectoryFilters(await searchParams);
  const people = f.view === "people";
  const [access, options, members, defs] = await Promise.all([
    getMyAccess(),
    getDirectoryOptions(),
    getMemberDirectory(),
    getCustomFieldDefs(people ? "contact" : "department"),
  ]);
  const canAdd = can(access, "log_records");
  const names = memberNames(members);
  const contacts = people ? await listContacts(f) : [];
  const departments = people ? [] : await listDepartments(f);
  const filtered = Boolean(f.q || f.kind || f.departmentId || f.subject);

  const tab = (view: "people" | "organizations", label: string) => (
    <Link
      href={view === "people" ? "/contacts" : "/contacts?view=organizations"}
      aria-current={f.view === view ? "page" : undefined}
      className={cx(
        "rounded-control px-3 py-1.5 text-table font-semibold",
        f.view === view
          ? "bg-brand text-on-brand"
          : "text-ink-muted hover:bg-surface-hover hover:text-ink",
      )}
    >
      {label}
    </Link>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">
          Contacts and Departments
        </h1>
        <div className="flex flex-wrap gap-2">
          <ExportLink
            href={csvHref(people ? "contacts" : "departments", exportQuery(f))}
          />
          {canAdd && (
            <>
              <Link href="/contacts/new" className={buttonClass("primary")}>
                Add contact
              </Link>
              <Link
                href="/departments/new"
                className={buttonClass("secondary")}
              >
                Add department
              </Link>
            </>
          )}
        </div>
      </div>

      <nav aria-label="Directory view" className="mt-4 flex gap-1">
        {tab("people", "People")}
        {tab("organizations", "Departments and organizations")}
      </nav>

      <form
        method="get"
        role="search"
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        {!people && <input type="hidden" name="view" value="organizations" />}
        <label className="flex flex-col gap-1.5 text-table font-semibold">
          Search
          <input
            type="search"
            name="q"
            defaultValue={f.q}
            placeholder={people ? "Name, title, email" : "Name or description"}
            className={cx(inputClass, "h-10 w-64")}
          />
        </label>
        {people ? (
          <label className="flex flex-col gap-1.5 text-table font-semibold">
            Department
            <select
              name="department"
              defaultValue={f.departmentId}
              className={selectClass}
            >
              <option value="">All</option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="flex flex-col gap-1.5 text-table font-semibold">
            Type
            <select name="kind" defaultValue={f.kind} className={selectClass}>
              <option value="">All</option>
              {DEPARTMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {DEPARTMENT_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1.5 text-table font-semibold">
          Subject area
          <select
            name="subject"
            defaultValue={f.subject}
            className={selectClass}
          >
            <option value="">All</option>
            {options.subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-10 items-center gap-2 text-table">
          <input
            type="checkbox"
            name="archived"
            value="1"
            defaultChecked={f.archived}
          />
          Show archived
        </label>
        <button type="submit" className={buttonClass("secondary")}>
          Apply
        </button>
        {(filtered || f.archived) && (
          <Link
            href={people ? "/contacts" : "/contacts?view=organizations"}
            className={buttonClass("quiet")}
          >
            Clear
          </Link>
        )}
      </form>

      <Panel
        className="relative mt-5 overflow-x-auto"
        aria-labelledby="results"
      >
        <h2 id="results" className="sr-only">
          {people ? "Contacts" : "Departments and organizations"}
        </h2>
        {people ? (
          <ContactsTable
            rows={contacts}
            defs={defs}
            members={names}
            empty={
              <EmptyState
                title={filtered ? "No contacts match" : "No contacts yet"}
              >
                {filtered
                  ? "Try a different search or clear the filters."
                  : "Add the administrators, staff and stakeholders SGA works with."}
              </EmptyState>
            }
          />
        ) : (
          <DepartmentsTable
            rows={departments}
            defs={defs}
            members={names}
            empty={
              <EmptyState
                title={filtered ? "Nothing matches" : "No departments yet"}
              >
                {filtered
                  ? "Try a different search or clear the filters."
                  : "Add the departments, offices and organizations SGA works with."}
              </EmptyState>
            }
          />
        )}
      </Panel>
    </>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Directory searchParams={searchParams} />
    </Suspense>
  );
}
