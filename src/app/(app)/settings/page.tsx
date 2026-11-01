import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ExportLink } from "@/components/exports/export-link";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";

export const metadata: Metadata = {
  title: "Settings and Administration · SGA Platform",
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
      <h1 className="font-display text-title font-extrabold">
        Settings and Administration
      </h1>
      <Panel className="mt-5 p-4">
        <Link href="/settings/members" className="text-ink-link underline">
          Members and invitations
        </Link>
        <p className="mt-1 text-table text-ink-muted">
          Positions, committees, statuses and the rest of the configuration
          arrive with the Settings screens.
        </p>
      </Panel>
      <Suspense fallback={null}>
        <TransitionPackage />
      </Suspense>
    </>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
