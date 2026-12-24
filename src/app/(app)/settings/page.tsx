import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ExportLink } from "@/components/exports/export-link";
import { SETTINGS_SECTIONS } from "@/lib/settings-sections";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";
import { PanelSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = {
  title: "Settings and Administration · SGA Platform",
};

const DESCRIPTIONS: Record<string, string> = {
  "/settings/members":
    "Invite people, resend or revoke invitations, assign positions, deactivate members.",
  "/settings/positions":
    "Create positions and set the tier that decides their access.",
  "/settings/lists":
    "Statuses, outcomes, categories, channels and communication statuses.",
  "/settings/custom-fields":
    "Extra fields on initiatives, communications, contacts and departments.",
  "/settings/reminders":
    "When updates are overdue, when they escalate and who is told.",
  "/settings/branding": "The SGA logo.",
  "/settings/autofill":
    "Turn screenshot and PDF autofill on or off and set the monthly limit.",
};

async function TransitionPackage() {
  await connection();
  if (!can(await getMyAccess(), "administer")) return null;
  return (
    <Panel className="mt-5 p-4" aria-labelledby="transition-package">
      <h2
        id="transition-package"
        className="font-display text-lead font-semibold"
      >
        End-of-term export
      </h2>
      <p className="mt-1 max-w-[68ch] text-table text-ink-muted">
        A ZIP of every record as CSV files (members, positions, committees,
        initiatives, communications, contacts, decisions, tasks and the rest),
        the attached documents, and a manifest with the row counts. Keep it with
        the transition files for the next term. It can be loaded into a blank
        database.
      </p>
      <div className="mt-3">
        <ExportLink href="/api/export/term" data-testid="export-term">
          Download end-of-term export
        </ExportLink>
      </div>
    </Panel>
  );
}

export default function SettingsPage() {
  return (
    <>
      <h1 className="font-display text-title font-semibold">
        Settings and Administration
      </h1>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {SETTINGS_SECTIONS.filter((s) => s.href !== "/settings").map((s) => (
          <li key={s.href}>
            <Panel className="p-4">
              <Link
                href={s.href}
                className="font-semibold text-ink-link underline"
              >
                {s.label}
              </Link>
              <p className="mt-1 text-table text-ink-muted">
                {DESCRIPTIONS[s.href]}
              </p>
            </Panel>
          </li>
        ))}
      </ul>
      <Suspense fallback={<PanelSkeleton label="end-of-term export" />}>
        <TransitionPackage />
      </Suspense>
    </>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
