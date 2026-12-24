import "server-only";
import type { NotificationEvent } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

export type NotificationItem = {
  id: string;
  event: NotificationEvent;
  title: string;
  body: string | null;
  url: string;
  createdAt: string;
  read: boolean;
};

export const NOTIFICATION_LIST_LIMIT = 20;

/** The signed-in member's newest notifications and their unread count (RLS: own
 * rows only). A failed read shows an empty bell rather than failing every page around it. */
export async function getMyNotifications(): Promise<{
  unread: number;
  items: NotificationItem[];
}> {
  const supabase = await createClient();
  const [unread, list] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null),
    supabase
      .from("notifications")
      .select("id, event, title, body, url, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(NOTIFICATION_LIST_LIMIT),
  ]);
  return {
    unread: unread.count ?? 0,
    items: (list.data ?? []).map((row) => ({
      id: row.id,
      event: row.event,
      title: row.title,
      body: row.body,
      url: row.url,
      createdAt: row.created_at,
      read: row.read_at !== null,
    })),
  };
}

/** Event -> whether email is on, for events the member has set. Absent means the default (on). */
export async function getMyEmailPreferences(): Promise<
  Partial<Record<NotificationEvent, boolean>>
> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notification_preferences")
    .select("event, email_enabled")
    .throwOnError();
  return Object.fromEntries(
    (data ?? []).map((row) => [row.event, row.email_enabled]),
  );
}
