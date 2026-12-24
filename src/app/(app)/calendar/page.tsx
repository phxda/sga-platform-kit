import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarViews } from "@/components/calendar/calendar-views";
import { MemberPicker } from "@/components/calendar/member-picker";
import { SubscribePanel } from "@/components/calendar/subscribe-panel";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { MetricBanner } from "@/components/filters/metric-banner";
import { AddNextAction } from "@/components/tasks/add-next-action";
import { TaskListPanel, TaskLists } from "@/components/tasks/task-lists";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { todayIso } from "@/lib/dates";
import { parseFilters } from "@/lib/filters";
import {
  metricLabel,
  parseMetricParam,
  withoutMetric,
  type TaskListMetric,
} from "@/lib/metric-links";
import { can } from "@/lib/permissions";
import {
  getMyCalendarFeed,
  listCalendarItems,
  type CalendarScope,
} from "@/server/queries/calendar";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listMetricTasks, listTasks } from "@/server/queries/tasks";
import { ListSkeleton } from "@/components/ui/page-skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

export const metadata: Metadata = {
  title: "Calendar and Follow-Ups · SGA Platform",
};

// Everyone sees their own items. Leadership (view_all_calendars) can pick another member or
// everyone with ?member=<id|all>; for anyone else the parameter is ignored.
// Opened from a dashboard number (?metric=followups_overdue plus the shared filters), the page
// first lists exactly the follow-ups that number counts.
async function Content({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const [access, members, params, feed] = await Promise.all([
    getMyAccess(),
    getMemberDirectory(),
    searchParams,
    getMyCalendarFeed(),
  ]);
  const canViewAll = can(access, "view_all_calendars");
  const memberParam = Array.isArray(params.member)
    ? params.member[0]
    : params.member;
  const requested = canViewAll ? memberParam : undefined;
  const metric = parseMetricParam(params, "tasks");
  const metricTasks = metric
    ? await listMetricTasks(metric.key as TaskListMetric, parseFilters(params))
    : null;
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-title font-semibold">
            Calendar and Follow-Ups
          </h1>
          <p className="mt-1 text-ink-muted">{description}</p>
        </div>
        <ExportLink
          href={csvHref("tasks", queryOf(params))}
          data-testid="export-csv"
        >
          Export follow-ups CSV
        </ExportLink>
      </div>
      {metric && metricTasks && (
        <div className="mt-5 flex flex-col gap-3">
          <MetricBanner
            label={metricLabel(metric)}
            count={metricTasks.length}
            noun={["follow-up", "follow-ups"]}
            clearHref={withoutMetric("/calendar", queryOf(params))}
            clearLabel="Show my calendar"
          />
          <TaskListPanel
            id="metric-tasks"
            title={metricLabel(metric)}
            tasks={metricTasks}
            today={today}
          />
        </div>
      )}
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
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
