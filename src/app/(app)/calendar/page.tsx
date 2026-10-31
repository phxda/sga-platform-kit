import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarViews } from "@/components/calendar/calendar-views";
import { MemberPicker } from "@/components/calendar/member-picker";
import { SubscribePanel } from "@/components/calendar/subscribe-panel";
import { AddNextAction } from "@/components/tasks/add-next-action";
import { TaskLists } from "@/components/tasks/task-lists";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { todayIso } from "@/lib/dates";
import { can } from "@/lib/permissions";
import {
  getMyCalendarFeed,
  listCalendarItems,
  type CalendarScope,
} from "@/server/queries/calendar";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listTasks } from "@/server/queries/tasks";

export const metadata: Metadata = {
  title: "Calendar and Follow-Ups · SGA Platform",
};

// Everyone sees their own items. Leadership (view_all_calendars) can pick another member or
// everyone with ?member=<id|all>; for anyone else the parameter is ignored.
async function Content({
  searchParams,
}: {
  searchParams: Promise<{ member?: string }>;
}) {
  await connection();
  const [access, members, params, feed] = await Promise.all([
    getMyAccess(),
    getMemberDirectory(),
    searchParams,
    getMyCalendarFeed(),
  ]);
  const canViewAll = can(access, "view_all_calendars");
  const requested = canViewAll ? params.member : undefined;
  const chosen = members.find((m) => m.id === requested);
  const scope: CalendarScope | null =
    requested === "all"
      ? { all: true }
      : chosen
        ? { memberId: chosen.id }
        : access.memberId
          ? { memberId: access.memberId }
          : null;
  const today = todayIso();
  const tasks = scope
    ? await listTasks(
        "all" in scope ? { all: true } : { ownerId: scope.memberId },
      )
    : [];
  const items = scope ? await listCalendarItems(scope, today, tasks) : [];
  const viewing =
    requested === "all"
      ? "all"
      : chosen && chosen.id !== access.memberId
        ? chosen.id
        : "me";
  const showOwner = scope !== null && "all" in scope;
  const description =
    viewing === "all"
      ? "Everyone's deadlines, target dates and meetings."
      : viewing === "me"
        ? "Your deadlines, target dates and meetings."
        : `${chosen?.name}'s deadlines, target dates and meetings.`;

  return (
    <>
      <h1 className="font-display text-title font-extrabold">
        Calendar and Follow-Ups
      </h1>
      <p className="mt-1 text-ink-muted">{description}</p>
      {canViewAll && (
        <div className="mt-4">
          <MemberPicker
            members={members.filter(
              (m) => m.active && m.id !== access.memberId,
            )}
            value={viewing}
          />
        </div>
      )}
      <Panel className="mt-5" aria-labelledby="add-task">
        <PanelHeading id="add-task">New task</PanelHeading>
        <AddNextAction
          members={members.filter((m) => m.active)}
          defaultOwnerId={access.memberId}
          canAdd={can(access, "log_records")}
          label="Add task"
        />
      </Panel>
      <div className="mt-5">
        <CalendarViews
          items={items}
          today={today}
          showOwner={showOwner}
          lists={
            <TaskLists tasks={tasks} today={today} showOwner={showOwner} />
          }
        />
      </div>
      <SubscribePanel
        createdAt={feed?.createdAt ?? null}
        lastAccessedAt={feed?.lastAccessedAt ?? null}
      />
    </>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ member?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
