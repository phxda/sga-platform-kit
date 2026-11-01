/**
 * Prototype app shell: sidebar (desktop), top bar, bottom bar (phone).
 * Task 2.3 builds the real shell from this.
 */
import {
  BarChartIcon,
  BellIcon,
  CalendarIcon,
  ChatBubbleIcon,
  DoubleArrowLeftIcon,
  GearIcon,
  HamburgerMenuIcon,
  HomeIcon,
  IdCardIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TargetIcon,
} from "@radix-ui/react-icons";
import type { ComponentType, ReactNode } from "react";
import { CommitteeIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/logo";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cx } from "@/lib/cx";
import type { Person } from "./data";

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true";
}>;

type Tab =
  | "home"
  | "initiatives"
  | "communications"
  | "committees"
  | "contacts"
  | "reports"
  | "calendar"
  | "settings";

const TABS: {
  key: Tab;
  label: string;
  icon: IconComponent;
  shortcut: string;
  leadershipOnly?: boolean;
}[] = [
  { key: "home", label: "Home Dashboard", icon: HomeIcon, shortcut: "G H" },
  {
    key: "initiatives",
    label: "Initiatives",
    icon: TargetIcon,
    shortcut: "G I",
  },
  {
    key: "communications",
    label: "Communications",
    icon: ChatBubbleIcon,
    shortcut: "G C",
  },
  {
    key: "committees",
    label: "Committees",
    icon: CommitteeIcon,
    shortcut: "G M",
  },
  {
    key: "contacts",
    label: "Contacts and Departments",
    icon: IdCardIcon,
    shortcut: "G D",
  },
  {
    key: "reports",
    label: "Reports and Analytics",
    icon: BarChartIcon,
    shortcut: "G R",
    leadershipOnly: true,
  },
  {
    key: "calendar",
    label: "Calendar and Follow-Ups",
    icon: CalendarIcon,
    shortcut: "G F",
  },
  {
    key: "settings",
    label: "Settings and Administration",
    icon: GearIcon,
    shortcut: "G S",
    leadershipOnly: true,
  },
];

function Sidebar({
  current,
  leadership,
}: {
  current: Tab;
  leadership: boolean;
}) {
  const tabs = TABS.filter((tab) => leadership || !tab.leadershipOnly);
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 z-30 hidden h-screen w-(--sga-sidebar-width-collapsed) shrink-0 flex-col bg-sidebar text-on-sidebar md:flex lg:w-(--sga-sidebar-width)"
    >
      <div className="flex h-(--sga-topbar-height) items-center gap-3 px-3.5 lg:px-4">
        <Logo tone="sidebar" size={36} />
        <span className="hidden font-display text-table leading-tight font-semibold lg:block">
          Johns Hopkins
          <br />
          Student Government
        </span>
      </div>

      <ul className="mt-3 flex flex-col gap-0.5 px-2">
        {tabs.map(({ key, label, icon: Icon, shortcut }) => {
          const active = key === current;
          return (
            <li key={key}>
              <a
                href="#"
                aria-current={active ? "page" : undefined}
                title={`${label} (${shortcut})`}
                className={cx(
                  "relative flex h-9 items-center gap-3 rounded-control px-3 text-table font-medium",
                  "focus-visible:outline-spirit",
                  active
                    ? "bg-sidebar-active text-on-sidebar"
                    : "text-on-sidebar-muted hover:bg-sidebar-hover hover:text-on-sidebar",
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-1.5 -left-2 w-[3px] rounded-r-[2px] bg-spirit"
                  />
                )}
                <Icon aria-hidden="true" className="size-[15px] shrink-0" />
                <span className="hidden truncate lg:inline">{label}</span>
                <span className="sr-only lg:hidden">{label}</span>
              </a>
            </li>
          );
        })}
      </ul>

      <div className="mt-auto flex flex-col gap-1 border-t border-on-sidebar-muted/20 px-2 py-3">
        <p className="hidden px-3 text-caption text-on-sidebar-muted lg:block">
          2026–27 session
        </p>
        <button
          type="button"
          className="flex h-9 items-center gap-3 rounded-control px-3 text-table text-on-sidebar-muted hover:bg-sidebar-hover hover:text-on-sidebar focus-visible:outline-spirit"
          title="Collapse sidebar ([)"
        >
          <DoubleArrowLeftIcon aria-hidden="true" className="shrink-0" />
          <span className="hidden lg:inline">Collapse</span>
          <span className="sr-only lg:hidden">Collapse sidebar</span>
        </button>
      </div>
    </nav>
  );
}

function TopBar({
  user,
  notifications,
}: {
  user: Person;
  notifications: number;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-(--sga-topbar-height) items-center gap-2 border-b border-line bg-canvas px-4 sm:gap-3 md:px-6">
      <span className="md:hidden">
        <Logo size={30} />
      </span>

      <button
        type="button"
        className="ml-auto hidden h-9 w-full max-w-md items-center gap-2.5 rounded-control border border-line-strong bg-surface px-3 text-left text-table text-ink-subtle hover:bg-surface-hover md:ml-0 md:flex"
      >
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="shrink-0 text-ink-muted"
        />
        <span className="flex-1 truncate">
          Search initiatives, people, departments
        </span>
        <Kbd>⌘K</Kbd>
      </button>
      <span className="ml-auto md:hidden">
        <button
          type="button"
          aria-label="Search"
          className={buttonClass("quiet", "md", true)}
        >
          <MagnifyingGlassIcon aria-hidden="true" className="size-[18px]" />
        </button>
      </span>

      <div className="flex items-center gap-1 sm:gap-2 md:ml-auto">
        <span className="hidden md:block">
          <button
            type="button"
            className={buttonClass("primary")}
            title="New (N)"
          >
            <PlusIcon aria-hidden="true" />
            New
            <Kbd tone="brand">N</Kbd>
          </button>
        </span>
        <button
          type="button"
          aria-label={`Notifications, ${notifications} unread`}
          className={cx(buttonClass("quiet", "md", true), "relative")}
        >
          <BellIcon aria-hidden="true" className="size-[18px]" />
          {notifications > 0 && (
            <span className="absolute top-0.5 right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-caption leading-none font-semibold text-on-brand tabular-nums ring-2 ring-canvas">
              {notifications}
            </span>
          )}
        </button>
        <button
          type="button"
          className="flex h-9 items-center gap-2 rounded-control px-1 text-left hover:bg-surface-hover sm:px-1.5"
        >
          <Avatar initials={user.initials} size={28} />
          <span className="sr-only">Account menu: </span>
          <span className="hidden flex-col leading-tight xl:flex">
            <span className="text-table font-semibold text-ink">
              {user.name}
            </span>
            <span className="text-caption text-ink-muted">{user.role}</span>
          </span>
        </button>
      </div>
    </header>
  );
}

function BottomBar({ current }: { current: Tab }) {
  const items: {
    key: Tab | "new" | "more";
    label: string;
    icon: IconComponent;
  }[] = [
    { key: "home", label: "Home", icon: HomeIcon },
    { key: "initiatives", label: "Initiatives", icon: TargetIcon },
    { key: "new", label: "New", icon: PlusIcon },
    { key: "calendar", label: "Calendar", icon: CalendarIcon },
    { key: "more", label: "More", icon: HamburgerMenuIcon },
  ];
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid h-(--sga-bottombar-height) grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items.map(({ key, label, icon: Icon }) => {
        const active = key === current;
        if (key === "new") {
          return (
            <button
              key={key}
              type="button"
              className="flex flex-col items-center justify-center gap-1"
            >
              <span className="inline-flex size-10 items-center justify-center rounded-panel bg-brand text-on-brand">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="sr-only">{label}</span>
            </button>
          );
        }
        return (
          <a
            key={key}
            href="#"
            aria-current={active ? "page" : undefined}
            className={cx(
              "relative flex flex-col items-center justify-center gap-1 text-caption font-medium",
              active ? "text-ink" : "text-ink-muted",
            )}
          >
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-5 top-0 h-[3px] rounded-b-[2px] bg-brand"
              />
            )}
            <Icon aria-hidden="true" className="size-[18px]" />
            {label}
          </a>
        );
      })}
    </nav>
  );
}

export function PrototypeShell({
  current,
  user,
  leadership = false,
  notifications = 0,
  children,
}: {
  current: Tab;
  user: Person;
  leadership?: boolean;
  notifications?: number;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <Sidebar current={current} leadership={leadership} />
      <div className="min-w-0 flex-1">
        <TopBar user={user} notifications={notifications} />
        <main className="px-4 pt-5 pb-[calc(var(--sga-bottombar-height)+2rem)] md:px-6 md:pt-6 md:pb-12 xl:px-8">
          {children}
        </main>
      </div>
      <BottomBar current={current} />
    </div>
  );
}
