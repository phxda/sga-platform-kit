import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = {
  title: "Settings and Administration · SGA Platform",
};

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
    </>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
