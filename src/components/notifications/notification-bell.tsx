"use client";

import * as Popover from "@radix-ui/react-popover";
import { BellIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import { formatDateTime } from "@/lib/dates";
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/server/actions/notifications";

export type BellNotification = {
  id: string;
  title: string;
  body: string | null;
  url: string;
  createdAt: string;
  read: boolean;
};

/**
 * The notification center: the bell with its unread count, and a list of the newest
 * notifications. Opening one marks it read and goes to its record. Fits a 375px screen.
 */
export function NotificationBell({
  unread,
  items,
}: {
  unread: number;
  items: BellNotification[];
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const markRead = (id: string) =>
    startTransition(async () => {
      await markNotificationRead({ id });
    });
  const markAll = () =>
    startTransition(async () => {
      await markAllNotificationsRead();
    });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Notifications, ${unread} unread`}
        className={cx(buttonClass("quiet", "md", true), "relative")}
      >
        <BellIcon aria-hidden="true" className="size-[18px]" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            data-testid="unread-count"
            className="absolute top-0.5 right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-caption leading-none font-semibold text-on-brand tabular-nums ring-2 ring-canvas"
          >
            {unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-label="Notifications"
          className="z-50 flex max-h-[min(32rem,calc(100dvh-5rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col rounded-sheet border border-line bg-surface-raised shadow-popover"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <p className="font-display text-section font-semibold">
              Notifications
            </p>
            <button
              type="button"
              onClick={markAll}
              disabled={unread === 0 || pending}
              className={buttonClass("ghost", "sm")}
            >
              Mark all read
            </button>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-table text-ink-muted">
              You&apos;re all caught up.
            </p>
          ) : (
            <ul
              aria-label="Recent notifications"
              className="min-h-0 flex-1 divide-y divide-line overflow-y-auto"
            >
              {items.map((item) => (
                <li
                  key={item.id}
                  data-read={item.read}
                  className="flex items-start gap-2 px-4 py-3"
                >
                  <span
                    aria-hidden="true"
                    className={cx(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      item.read ? "bg-transparent" : "bg-brand",
                    )}
                  />
                  <Link
                    href={item.url}
                    onClick={() => {
                      if (!item.read) markRead(item.id);
                      setOpen(false);
                    }}
                    className="min-w-0 flex-1 rounded-control hover:text-ink-link"
                  >
                    <span
                      className={cx(
                        "block text-table break-words",
                        item.read ? "text-ink" : "font-semibold text-ink",
                      )}
                    >
                      {item.read ? null : (
                        <span className="sr-only">Unread: </span>
                      )}
                      {item.title}
                    </span>
                    {item.body && (
                      <span className="mt-0.5 block text-caption break-words text-ink-muted">
                        {item.body}
                      </span>
                    )}
                    <span className="mt-0.5 block text-caption text-ink-muted">
                      {formatDateTime(item.createdAt)}
                    </span>
                  </Link>
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => markRead(item.id)}
                      disabled={pending}
                      aria-label={`Mark read: ${item.title}`}
                      className={buttonClass("quiet", "sm")}
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
