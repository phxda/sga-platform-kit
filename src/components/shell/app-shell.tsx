"use client";

import * as Popover from "@radix-ui/react-popover";
import {
  BarChartIcon,
  CalendarIcon,
  ChatBubbleIcon,
  CardStackIcon,
  DoubleArrowLeftIcon,
  DoubleArrowRightIcon,
  GearIcon,
  HamburgerMenuIcon,
  HomeIcon,
  IdCardIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TargetIcon,
} from "@radix-ui/react-icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  NotificationBell,
  type BellNotification,
} from "@/components/notifications/notification-bell";
import { QuickActions } from "@/components/quick-actions/quick-actions";
import { CommandPalette } from "@/components/search/command-palette";
import { Avatar, initialsOf } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { CommitteeIcon } from "@/components/ui/icons";
import { Kbd } from "@/components/ui/kbd";
import { Logo } from "@/components/ui/logo";
import { Sheet } from "@/components/ui/sheet";
import { cx } from "@/lib/cx";
import type { QuickActionKey } from "@/lib/quick-actions";
import { tabForPath, tabForShortcut, type TabKey } from "@/lib/nav";
import { signOut } from "@/server/actions/auth";

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true";
}>;

const ICONS: Record<TabKey, IconComponent> = {
  home: HomeIcon,
  initiatives: TargetIcon,
  communications: ChatBubbleIcon,
  committees: CommitteeIcon,
  contacts: IdCardIcon,
  reports: BarChartIcon,
  calendar: CalendarIcon,
  finance: CardStackIcon,
  settings: GearIcon,
};

export type ShellTab = {
  key: TabKey;
  label: string;
  href: string;
  shortcut: string;
};

const COLLAPSE_KEY = "sga.sidebar.collapsed";

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

export function AppShell({
  tabs,
  user,
  unreadNotifications,
  notifications,
  quickActions,
  logoSrc = null,
  children,
}: {
  /** Only the tabs this member may open. */
  tabs: readonly ShellTab[];
  user: { id: string; name: string; role: string };
  unreadNotifications: number;
  notifications: BellNotification[];
  /** The +New actions this member's tier may use (`quickActionsFor`); none hides +New. */
  quickActions: readonly QuickActionKey[];
  /** Public URL of the uploaded logo; null shows the placeholder (D8). */
  logoSrc?: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const current = tabForPath(pathname)?.key ?? null;

  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  // An action chosen in the search palette; `session` makes each choice a new request.
  const [launch, setLaunch] = useState<{
    key: QuickActionKey;
    session: number;
  } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const chord = useRef<number | null>(null);
  const canCreate = quickActions.length > 0;

  useEffect(() => {
    try {
      // Reading the saved preference after mount avoids a server/client mismatch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage unavailable: stay expanded */
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((value) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      } catch {
        /* storage unavailable: the choice lasts for this visit */
      }
      return !value;
    });
  }, []);

  // Keyboard: Cmd/Ctrl+K search, N new (then a letter, handled by the menu), [ collapse,
  // G then a letter for a tab.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || document.querySelector("[role=dialog]")) {
        return;
      }
      const key = event.key.toLowerCase();
      if (chord.current !== null) {
        window.clearTimeout(chord.current);
        chord.current = null;
        const tab = tabForShortcut(tabs, key);
        if (tab) {
          event.preventDefault();
          router.push(tab.href);
        }
        return;
      }
      if (key === "g") {
        chord.current = window.setTimeout(() => {
          chord.current = null;
        }, 1200);
      } else if (key === "n" && canCreate) {
        event.preventDefault();
        setNewOpen(true);
      } else if (key === "[") {
        toggleCollapsed();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tabs, router, canCreate, toggleCollapsed]);

  const initials = initialsOf(user.name);
  const find = (key: TabKey) => tabs.find((t) => t.key === key);
  const first = [find("home"), find("initiatives")].filter((t): t is ShellTab =>
    Boolean(t),
  );
  const calendar = find("calendar");

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        data-print="hide"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <nav
        aria-label="Main"
        data-print="hide"
        data-collapsed={collapsed}
        className={cx(
          "sticky top-0 z-30 hidden h-screen w-(--sga-sidebar-width-collapsed) shrink-0 flex-col bg-sidebar text-on-sidebar md:flex",
          !collapsed && "lg:w-(--sga-sidebar-width)",
        )}
      >
        <div className="flex h-(--sga-topbar-height) items-center gap-3 px-3.5 lg:px-4">
          <Logo src={logoSrc} tone="sidebar" size={36} />
          {!collapsed && (
            <span className="hidden font-display text-table leading-tight font-semibold lg:block">
              Johns Hopkins
              <br />
              Student Government
            </span>
          )}
        </div>

        <ul className="mt-3 flex flex-col gap-0.5 px-2">
          {tabs.map(({ key, label, href, shortcut }) => {
            const Icon = ICONS[key];
            const active = key === current;
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  title={
                    tabForShortcut(tabs, shortcut)?.key === key
                      ? `${label} (G ${shortcut})`
                      : label
                  }
                  className={cx(
                    "relative flex h-9 items-center gap-3 rounded-control px-3 text-table font-medium focus-visible:outline-spirit",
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
                  <span
                    className={cx(
                      "sr-only",
                      !collapsed && "lg:not-sr-only lg:truncate",
                    )}
                  >
                    {label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-auto hidden border-t border-on-sidebar-muted/20 px-2 py-3 lg:block">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-pressed={collapsed}
            title={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
            className="flex h-9 w-full items-center gap-3 rounded-control px-3 text-table text-on-sidebar-muted hover:bg-sidebar-hover hover:text-on-sidebar focus-visible:outline-spirit"
          >
            {collapsed ? (
              <DoubleArrowRightIcon aria-hidden="true" className="shrink-0" />
            ) : (
              <DoubleArrowLeftIcon aria-hidden="true" className="shrink-0" />
            )}
            <span className={collapsed ? "sr-only" : undefined}>
              {collapsed ? "Expand sidebar" : "Collapse"}
            </span>
          </button>
        </div>
      </nav>

      <div className="min-w-0 flex-1">
        <header
          data-print="hide"
          className="sticky top-0 z-20 flex h-(--sga-topbar-height) items-center gap-2 border-b border-line bg-canvas px-4 sm:gap-3 md:px-6"
        >
          <span className="md:hidden">
            <Logo src={logoSrc} size={30} />
          </span>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-haspopup="dialog"
            className="hidden h-9 w-full max-w-md items-center gap-2.5 rounded-control border border-line-strong bg-surface px-3 text-left text-table text-ink-subtle hover:bg-surface-hover md:flex"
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
          <button
            type="button"
            aria-label="Search"
            aria-haspopup="dialog"
            onClick={() => setSearchOpen(true)}
            className={cx(
              buttonClass("quiet", "md", true),
              "ml-auto md:hidden",
            )}
          >
            <MagnifyingGlassIcon aria-hidden="true" className="size-[18px]" />
          </button>

          <div className="flex items-center gap-1 sm:gap-2 md:ml-auto">
            {canCreate && (
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                className={cx(buttonClass("primary"), "hidden md:inline-flex")}
              >
                <PlusIcon aria-hidden="true" />
                New
                <Kbd tone="brand">N</Kbd>
              </button>
            )}
            <NotificationBell
              unread={unreadNotifications}
              items={notifications}
            />

            <Popover.Root open={menuOpen} onOpenChange={setMenuOpen}>
              <Popover.Trigger className="flex h-9 items-center gap-2 rounded-control px-1 text-left hover:bg-surface-hover sm:px-1.5">
                <Avatar initials={initials} size={28} />
                <span className="sr-only">
                  Account menu: <span className="xl:hidden">{user.name}</span>
                </span>
                <span className="hidden flex-col leading-tight xl:flex">
                  <span className="text-table font-semibold text-ink">
                    {user.name}
                  </span>
                  <span className="text-caption text-ink-muted">
                    {user.role}
                  </span>
                </span>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 flex w-56 flex-col rounded-sheet border border-line bg-surface-raised p-1 shadow-popover"
                >
                  <p className="truncate px-3 py-2 text-table font-semibold">
                    {user.name}
                  </p>
                  <MenuLink
                    href="/my-work"
                    onNavigate={() => setMenuOpen(false)}
                  >
                    My Work
                  </MenuLink>
                  <MenuLink
                    href="/account"
                    onNavigate={() => setMenuOpen(false)}
                  >
                    Profile
                  </MenuLink>
                  <form action={signOut}>
                    <button
                      type="submit"
                      className="flex h-9 w-full items-center rounded-control px-3 text-left text-table hover:bg-surface-hover"
                    >
                      Sign out
                    </button>
                  </form>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </header>

        <main
          id="main"
          className="px-4 pt-5 pb-[calc(var(--sga-bottombar-height)+2rem)] md:px-6 md:pt-6 md:pb-12 xl:px-8"
        >
          <div className="max-w-[90rem]">{children}</div>
        </main>
      </div>

      <nav
        aria-label="Quick"
        data-print="hide"
        className="fixed inset-x-0 bottom-0 z-30 flex h-(--sga-bottombar-height) border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {first.map((item) => (
          <BottomLink
            key={item.key}
            item={item}
            label={item.key === "home" ? "Home" : item.label}
            active={item.key === current}
          />
        ))}
        {canCreate && (
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="flex flex-1 flex-col items-center justify-center"
          >
            <span className="inline-flex size-10 items-center justify-center rounded-panel bg-brand text-on-brand">
              <PlusIcon aria-hidden="true" className="size-5" />
            </span>
            <span className="sr-only">New</span>
          </button>
        )}
        {calendar && (
          <BottomLink
            item={calendar}
            label="Calendar"
            active={calendar.key === current}
          />
        )}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-1 text-caption font-medium text-ink-muted"
        >
          <HamburgerMenuIcon aria-hidden="true" className="size-[18px]" />
          More
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="More">
        <ul className="flex flex-col gap-1">
          {tabs.map(({ key, label, href }) => {
            const Icon = ICONS[key];
            return (
              <li key={key}>
                <Link
                  href={href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={key === current ? "page" : undefined}
                  className={cx(
                    "flex h-11 items-center gap-3 rounded-control px-3 text-body hover:bg-surface-hover",
                    key === current && "bg-surface-selected font-semibold",
                  )}
                >
                  <Icon aria-hidden="true" className="size-[18px]" />
                  {label}
                </Link>
              </li>
            );
          })}
          {[
            ["/my-work", "My Work"],
            ["/account", "Profile"],
          ].map(([href, label]) => (
            <li key={href}>
              <Link
                href={href!}
                onClick={() => setMoreOpen(false)}
                className="flex h-11 items-center rounded-control px-3 text-body hover:bg-surface-hover"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>

      {canCreate && (
        <QuickActions
          actions={quickActions}
          open={newOpen}
          onOpenChange={setNewOpen}
          pathname={pathname}
          launch={launch}
        />
      )}

      <CommandPalette
        open={searchOpen}
        onOpenChange={setSearchOpen}
        memberId={user.id}
        tabs={tabs}
        actions={quickActions}
        onAction={(key) =>
          setLaunch((current) => ({
            key,
            session: (current?.session ?? 0) + 1,
          }))
        }
      />
    </div>
  );
}

function MenuLink({
  href,
  onNavigate,
  children,
}: {
  href: string;
  onNavigate: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="flex h-9 items-center rounded-control px-3 text-table hover:bg-surface-hover"
    >
      {children}
    </Link>
  );
}

function BottomLink({
  item,
  label,
  active,
}: {
  item: ShellTab;
  label: string;
  active: boolean;
}) {
  const Icon = ICONS[item.key];
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "relative flex flex-1 flex-col items-center justify-center gap-1 text-caption font-medium",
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
    </Link>
  );
}
