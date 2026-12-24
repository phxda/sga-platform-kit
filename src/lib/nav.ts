import { can, type Access, type Capability } from "@/lib/permissions";

/**
 * The eight tabs in the order the spec lists them (plan/SPEC.md, Structure and Navigation),
 * plus Finance (task 11.3) for members with `finance_access`. Finance takes `G` then `F`
 * where it is shown, ahead of Calendar's (the sidebar link and the phone bar still open Calendar).
 */
export type TabKey =
  | "home"
  | "initiatives"
  | "communications"
  | "committees"
  | "contacts"
  | "reports"
  | "calendar"
  | "finance"
  | "settings";

export type Tab = {
  key: TabKey;
  label: string;
  href: string;
  /** Second key of the `G` then letter shortcut. */
  shortcut: string;
  /** Capability needed to open the tab; absent means every active member. */
  capability?: Capability;
};

export const TABS: readonly Tab[] = [
  { key: "home", label: "Home Dashboard", href: "/", shortcut: "H" },
  {
    key: "initiatives",
    label: "Initiatives",
    href: "/initiatives",
    shortcut: "I",
  },
  {
    key: "communications",
    label: "Communications",
    href: "/communications",
    shortcut: "C",
  },
  {
    key: "committees",
    label: "Committees",
    href: "/committees",
    shortcut: "M",
  },
  {
    key: "contacts",
    label: "Contacts and Departments",
    href: "/contacts",
    shortcut: "D",
  },
  {
    key: "reports",
    label: "Reports and Analytics",
    href: "/reports",
    shortcut: "R",
    capability: "reports_tab",
  },
  {
    key: "calendar",
    label: "Calendar and Follow-Ups",
    href: "/calendar",
    shortcut: "F",
  },
  {
    key: "finance",
    label: "Finance",
    href: "/finance",
    shortcut: "F",
    capability: "finance_access",
  },
  {
    key: "settings",
    label: "Settings and Administration",
    href: "/settings",
    shortcut: "S",
    capability: "administer",
  },
];

/** The tab a letter after `G` opens. Finance and Calendar both have F: Finance wins for those who see it. */
export const tabForShortcut = <T extends { shortcut: string }>(
  tabs: readonly T[],
  letter: string,
): T | undefined =>
  tabs.findLast((t) => t.shortcut.toLowerCase() === letter.toLowerCase());

export const tabByKey = (key: TabKey): Tab =>
  TABS.find((tab) => tab.key === key)!;

/** The tabs this member may open. The database still enforces; this hides what it would refuse. */
export function visibleTabs(access: Access): Tab[] {
  return TABS.filter((tab) => !tab.capability || can(access, tab.capability));
}

/** The tab a path belongs to, or null for pages outside the tabs (My Work, account). */
export function tabForPath(pathname: string): Tab | null {
  if (pathname === "/") return tabByKey("home");
  return (
    TABS.find(
      (tab) =>
        tab.href !== "/" &&
        (pathname === tab.href || pathname.startsWith(`${tab.href}/`)),
    ) ?? null
  );
}
