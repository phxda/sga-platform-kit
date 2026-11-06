// The Committees tab (task 6.4): which tab of a committee page is open, where a Committee
// Lead lands, and how the committee report reads. Pure and client-safe; the numbers come
// from public.committee_report_metrics (task 6.1, gated to D4's audience in task 6.4).

import { chartDescription } from "@/lib/senator-report";
import type { CommitteeReportKey } from "@/lib/metrics";
import type { Access } from "@/lib/permissions";
import { can } from "@/lib/permissions";

export const COMMITTEE_TABS = [
  "members",
  "initiatives",
  "communications",
  "minutes",
  "assignments",
  "report",
] as const;
export type CommitteeTab = (typeof COMMITTEE_TABS)[number];

export const TAB_LABELS: Record<CommitteeTab, string> = {
  members: "Members",
  initiatives: "Initiatives",
  communications: "Communications",
  minutes: "Minutes",
  assignments: "Assignments",
  report: "Report",
};

/** Whether this person may see the Assignments tab and generate the report (D4). */
export function canSeeCommitteeReport(
  access: Access,
  committeeId: string,
): boolean {
  return can(access, "committee_report_own", { committeeIds: [committeeId] });
}

/**
 * Whether this person is offered the Minutes tab (task 12.2): the committee's members and
 * Leadership, the people who read its minutes. Someone who uploads minutes for a committee
 * they are not on is taken straight to the review and needs no tab.
 */
export function canSeeCommitteeMinutes(
  access: Access,
  committeeId: string,
): boolean {
  return (
    access.committeeIds.includes(committeeId) || can(access, "edit_any_record")
  );
}

/** The tabs this person is offered on a committee page. */
export function tabsFor(access: Access, committeeId: string): CommitteeTab[] {
  const report = canSeeCommitteeReport(access, committeeId);
  const minutes = canSeeCommitteeMinutes(access, committeeId);
  return COMMITTEE_TABS.filter((t) => {
    if (t === "minutes") return minutes;
    if (t === "assignments" || t === "report") return report;
    return true;
  });
}

/** `?tab=` as one of the offered tabs; anything else is Members. */
export function parseTab(
  value: string | string[] | undefined,
  offered: readonly CommitteeTab[],
): CommitteeTab {
  const v = Array.isArray(value) ? value[0] : value;
  return offered.find((t) => t === v) ?? "members";
}

/**
 * Where /committees sends someone. A Committee Lead of exactly one committee lands on it;
 * a lead of several, Leadership, or anyone else sees the index (the committees a
 * lead leads are marked there). `?all=1` always shows the index.
 */
export function committeeLanding(
  access: Access,
  all: boolean,
): { redirectTo: string | null; ledIds: readonly string[] } {
  const ledIds = [...new Set(access.leadCommitteeIds)];
  // Leadership wants the whole list even when it also chairs a committee.
  if (!all && ledIds.length === 1 && !access.tiers.includes("leadership"))
    return { redirectTo: `/committees/${ledIds[0]}`, ledIds };
  return { redirectTo: null, ledIds };
}

// ---------------------------------------------------------------------------------------
// The report
// ---------------------------------------------------------------------------------------

export type CommitteeReportRow = { key: CommitteeReportKey; label: string };

/** Activity in the period: the table's first block and the chart's bars. */
export const ACTIVITY_ROWS: readonly CommitteeReportRow[] = [
  { key: "active", label: "Active initiatives" },
  { key: "completed", label: "Completed" },
  { key: "outstanding", label: "Outstanding actions" },
  { key: "cross_committee", label: "Cross-committee collaborations" },
  { key: "communications", label: "External communications" },
];

/** Progress against the committee's goals (initiatives due in the period). */
export const GOAL_ROWS: readonly CommitteeReportRow[] = [
  { key: "goals_total", label: "Goals (initiatives due in the period)" },
  { key: "goals_done", label: "Done" },
  { key: "goals_discontinued", label: "Discontinued" },
  { key: "goals_on_track", label: "On track" },
  { key: "goals_at_risk", label: "At risk" },
];

export const CHART_ROWS: readonly CommitteeReportRow[] = [
  ...ACTIVITY_ROWS,
  { key: "goals_done", label: "Goals done" },
  { key: "goals_on_track", label: "Goals on track" },
  { key: "goals_at_risk", label: "Goals at risk" },
];

/** goals_progress (a 0 to 1 fraction, null when nothing counts) as "33%" or "n/a". */
export function formatProgress(value: number | null | undefined): string {
  if (value === null || value === undefined) return "n/a";
  return `${Math.round(value * 100)}%`;
}

export { chartDescription };
