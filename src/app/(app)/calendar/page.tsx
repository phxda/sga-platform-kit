import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { AddNextAction } from "@/components/tasks/add-next-action";
import { TaskLists } from "@/components/tasks/task-lists";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { todayIso } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listTasks } from "@/server/queries/tasks";

export const metadata: Metadata = {
  title: "Calendar and Follow-Ups · SGA Platform",
};

// Everyone sees their own items; Leadership (view_all_calendars) sees everyone's.
async function Content() {
  await connection();
  const [access, members] = await Promise.all([
    getMyAccess(),
    getMemberDirectory(),
  ]);
  const all = can(access, "view_all_calendars");
  const tasks = all
    ? await listTasks({ all: true })
    : access.memberId
      ? await listTasks({ ownerId: access.memberId })
      : [];
  return (
    <>
      <h1 className="font-display text-title font-extrabold">
        Calendar and Follow-Ups
      </h1>
      <p className="mt-1 text-ink-muted">
        {all
          ? "Everyone's next actions and follow-ups."
          : "Your next actions and follow-ups."}
      </p>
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
        <TaskLists tasks={tasks} today={todayIso()} showOwner={all} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
