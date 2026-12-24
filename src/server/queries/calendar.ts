import "server-only";
import type { CalendarItem } from "@/lib/calendar";
import { formatTimeHm, timeHm } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { StatusKind } from "@/lib/status-kinds";
import { taskRecords } from "@/lib/tasks";
import type { TaskRow } from "@/server/queries/tasks";

// Reads for the calendar views (task 5.4), under the caller's session. The page loads the
// tasks (it needs them for the lists too) and passes them in. `scope` is one
// member's own items or, for Leadership (the page checks `view_all_calendars`), everyone's.
// The ICS feed is built by `public.calendar_feed` with the same three kinds of item.

export type CalendarScope = { memberId: string } | { all: true };

export async function listCalendarItems(
  scope: CalendarScope,
  today: string,
  tasks: TaskRow[],
): Promise<CalendarItem[]> {
  const supabase = await createClient();
  const memberId = "memberId" in scope ? scope.memberId : null;

  const taskItems: CalendarItem[] = tasks.map((t) => ({
    id: `task-${t.id}`,
    kind: "task",
    date: t.dueDate,
    time: null,
    title: t.title,
    ref: t.ref,
    href: taskRecords(t)[0]?.href ?? null,
    statusKind:
      t.status === "done" ? "done" : t.dueDate < today ? "attention" : "active",
    statusLabel:
      t.status === "done" ? "Done" : t.dueDate < today ? "Overdue" : "Open",
    overdue: t.status === "open" && t.dueDate < today,
    ownerName: memberId ? null : t.ownerName,
  }));

  // Initiative target dates: initiatives the member leads or supports that are still open.
  let initiativeQuery = supabase
    .from("initiatives")
    .select(
      `id, ref, title, target_date, initiative_statuses(kind, label), initiative_owners${memberId ? "!inner" : ""}(member_id)`,
    )
    .order("target_date")
    .limit(1000);
  if (memberId) {
    initiativeQuery = initiativeQuery.eq(
      "initiative_owners.member_id",
      memberId,
    );
  }
  const { data: initiatives } = await initiativeQuery.throwOnError();
  const initiativeItems: CalendarItem[] = (
    (initiatives ?? []) as unknown as {
      id: string;
      ref: string;
      title: string;
      target_date: string;
      initiative_statuses: { kind: StatusKind; label: string } | null;
    }[]
  )
    .filter(
      (i) =>
        i.initiative_statuses &&
        i.initiative_statuses.kind !== "done" &&
        i.initiative_statuses.kind !== "discontinued",
    )
    .map((i) => ({
      id: `initiative-${i.id}`,
      kind: "initiative" as const,
      date: i.target_date,
      time: null,
      title: i.title,
      ref: i.ref,
      href: `/initiatives/${i.ref}`,
      statusKind: i.initiative_statuses!.kind,
      statusLabel: i.initiative_statuses!.label,
      overdue: false,
      ownerName: null,
    }));

  // Logged meetings: communications on a channel of kind "meeting" that the member was
  // responsible for or took part in.
  let meetingQuery = supabase
    .from("communications")
    .select(
      "id, ref, subject, occurred_at, communication_channels!inner(kind), responsible:members!communications_responsible_member_id_fkey(display_name)",
    )
    .eq("communication_channels.kind", "meeting")
    .order("occurred_at", { ascending: false })
    .limit(1000);
  if (memberId) {
    const { data: parts } = await supabase
      .from("communication_participants")
      .select("communication_id")
      .eq("member_id", memberId)
      .throwOnError();
    const ids = (parts ?? []).map((p) => p.communication_id);
    meetingQuery = meetingQuery.or(
      ids.length
        ? `responsible_member_id.eq.${memberId},id.in.(${ids.join(",")})`
        : `responsible_member_id.eq.${memberId}`,
    );
  }
  const { data: meetings } = await meetingQuery.throwOnError();
  const now = Date.now();
  const meetingItems: CalendarItem[] = (
    (meetings ?? []) as unknown as {
      id: string;
      ref: string;
      subject: string;
      occurred_at: string;
      responsible: { display_name: string } | null;
    }[]
  ).map((c) => {
    const future = new Date(c.occurred_at).getTime() > now;
    return {
      id: `meeting-${c.id}`,
      kind: "meeting" as const,
      date: new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(c.occurred_at)),
      time: formatTimeHm(timeHm(c.occurred_at)),
      title: c.subject,
      ref: c.ref,
      href: `/communications/${c.ref}`,
      statusKind: future ? ("planned" as const) : ("done" as const),
      statusLabel: future ? "Scheduled" : "Held",
      overdue: false,
      ownerName: memberId ? null : (c.responsible?.display_name ?? null),
    };
  });

  return [...taskItems, ...initiativeItems, ...meetingItems];
}

/** The signed-in member's calendar link record (never the token: only its hash is stored). */
export async function getMyCalendarFeed(): Promise<{
  createdAt: string;
  lastAccessedAt: string | null;
} | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("calendar_feeds")
    .select("created_at, last_accessed_at")
    .maybeSingle()
    .throwOnError();
  return data
    ? { createdAt: data.created_at, lastAccessedAt: data.last_accessed_at }
    : null;
}
