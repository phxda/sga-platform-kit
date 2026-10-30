"use client";

import { DesktopIcon, MoonIcon, SunIcon } from "@radix-ui/react-icons";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cx } from "@/lib/cx";

type ThemeChoice = "system" | "light" | "dark";

const STORAGE_KEY = "sga-prototype-theme";

function applyTheme(theme: ThemeChoice) {
  if (theme === "system") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", theme);
  }
}

const PAGES = [
  { href: "/prototypes/dashboard", label: "Dashboard" },
  { href: "/prototypes/initiative", label: "Initiative" },
  { href: "/prototypes/quick-log", label: "Quick log" },
];

const THEMES: { value: ThemeChoice; label: string; icon: typeof SunIcon }[] = [
  { value: "system", label: "System", icon: DesktopIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
];

/** Review strip above each prototype: switch pages and force a theme. */
export function PrototypeBar() {
  const pathname = usePathname();
  const [theme, setTheme] = useState<ThemeChoice>("system");

  // Keep the reviewer's choice across prototype pages (per browser only).
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      // Storage can be unavailable (private windows); fall back to system.
    }
    if (stored === "light" || stored === "dark") {
      applyTheme(stored);
      setTheme(stored); // eslint-disable-line react-hooks/set-state-in-effect -- syncing from storage after mount
    }
  }, []);

  function choose(next: ThemeChoice) {
    setTheme(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore: the choice still applies to this page.
    }
  }

  return (
    <div className="relative z-40 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface-sunken px-4 py-1.5 text-caption text-ink-muted md:px-6">
      <span className="font-semibold text-ink">Prototype, demo data</span>
      <nav aria-label="Prototypes" className="flex gap-3">
        {PAGES.map((page) => (
          <a
            key={page.href}
            href={page.href}
            aria-current={pathname === page.href ? "page" : undefined}
            className={cx(
              "hover:text-ink hover:underline",
              pathname === page.href && "font-semibold text-ink underline",
            )}
          >
            {page.label}
          </a>
        ))}
      </nav>
      <div
        role="radiogroup"
        aria-label="Theme"
        className="ml-auto flex items-center gap-0.5"
      >
        {THEMES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            onClick={() => choose(value)}
            className={cx(
              "inline-flex h-6 items-center gap-1 rounded-control px-1.5",
              theme === value
                ? "bg-surface font-semibold text-ink"
                : "hover:text-ink",
            )}
          >
            <Icon aria-hidden="true" className="size-3" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
