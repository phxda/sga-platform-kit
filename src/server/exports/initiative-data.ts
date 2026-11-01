import "server-only";
import { memberNames } from "@/lib/custom-fields/engine";
import { describeChanges } from "@/lib/changelog";
import { formatDate, formatDateTime } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { listCommunicationsByIds } from "@/server/queries/directory";
import {
  getInitiativeFormOptions,
  getInitiativeRecord,
  listBlockers,
  listInitiativeAudit,
  listProgressUpdates,
} from "@/server/queries/initiatives";
import { getLinkedRecords } from "@/server/queries/links";
import { getMemberDirectory } from "@/server/queries/members";
import { listTasksFor } from "@/server/queries/tasks";

// What the initiative PDF holds (task 7.3), read with the initiative page's own queries under
// the caller's session: the record, owners, blockers, progress updates, linked communications
// and decisions, follow-ups, and the full changelog (every audit row, in words).

type Entry = { heading: string; body: string };

export type InitiativeDoc = {
  ref: string;
  title: string;
  status: string;
  outcome: string | null;
  category: string;
  details: string[][];
  description: string;
  progressSummary: string | null;
  outcomeText: string | null;
  lessonsLearned: string | null;
  handoffNotes: string | null;
  notes: string | null;
  blockers: Entry[];
  updates: Entry[];
  communications: Entry[];
  decisions: Entry[];
  tasks: string[][];
  history: string[][];
};

export async function loadInitiativeDoc(
  ref: string,
): Promise<InitiativeDoc | null> {
  const record = await getInitiativeRecord(ref.toUpperCase());
  if (!record) return null;
  const supabase = await createClient();
  const [
    options,
    statuses,
    defs,
    members,
    updates,
    blockers,
    audit,
    tasks,
    linked,
  ] = await Promise.all([
    getInitiativeFormOptions(record),
    getConfigList("initiative_statuses", true),
    getCustomFieldDefs("initiative", true),
    getMemberDirectory(),
    listProgressUpdates(record.id),
    listBlockers(record.id),
    listInitiativeAudit(record.id),
    listTasksFor({ initiativeId: record.id }),
    getLinkedRecords("initiative", record.id),
  ]);
  const communications = await listCommunicationsByIds(
    linked.filter((l) => l.type === "communication").map((l) => l.id),
  );
  const decisionIds = linked
    .filter((l) => l.type === "decision")
    .map((l) => l.id);
  const decisions = decisionIds.length
    ? ((
        await supabase
          .from("decisions")
          .select("ref, title, decided_on, decided_by, description")
          .in("id", decisionIds)
          .order("decided_on")
      ).data ?? [])
    : [];

  const statusName = (id: string | null) =>
    statuses.find((x) => x.id === id)?.label ?? "";
  const nameOf = (o: { kind: string; id: string }) =>
    options.assignees.find((a) => a.id === `${o.kind}:${o.id}`)?.name ??
    "A former member";
  const owners = (role: "lead" | "supporter") =>
    record.owners
      .filter((o) => o.role === role)
      .map(nameOf)
      .join(", ") || "None";
  const committees = (
    await supabase
      .from("committees")
      .select("name")
      .in("id", record.committeeIds.length ? record.committeeIds : [""])
  ).data;
  const outcome =
    options.outcomes.find((o) => o.id === record.outcomeId)?.label ?? null;
  const category =
    options.categories.find((c) => c.id === record.categoryId)?.label ?? "";
  const originator =
    members.find((m) => m.id === record.originatingMemberId)?.name ??
    "A former member";

  const changes = describeChanges(audit, {
    defs,
    members: memberNames(members),
  });

  return {
    ref: record.ref,
    title: record.title,
    status: statusName(record.statusId),
    outcome,
    category,
    details: [
      ["Led by", owners("lead")],
      ["Supported by", owners("supporter")],
      ["Originated by", originator],
      [
        "Committees",
        (committees ?? []).map((c) => c.name).join(", ") || "None",
      ],
      [
        "Start date",
        record.startDate ? formatDate(record.startDate) : "Not set",
      ],
      ["Target date", formatDate(record.targetDate)],
      ["Created", formatDate(record.createdAt)],
      ["Last update", formatDate(record.lastUpdateAt)],
      ["Closed", record.closedAt ? formatDate(record.closedAt) : "Open"],
    ],
    description: record.description,
    progressSummary: record.progressSummary,
    outcomeText: [outcome, record.outcomeExplanation]
      .filter(Boolean)
      .join(". "),
    lessonsLearned: record.lessonsLearned,
    handoffNotes: record.handoffNotes,
    notes: record.notes,
    blockers: blockers.map((b) => ({
      heading: `${b.resolvedAt ? "Resolved" : "Open"}. Raised ${formatDate(b.raisedAt)}${b.raisedByName ? ` by ${b.raisedByName}` : ""}${b.needsLeadershipAttention ? ". Needs Leadership attention" : ""}`,
      body: [
        b.description,
        b.supportNeeded ? `Support needed: ${b.supportNeeded}` : "",
        b.resolvedAt
          ? `Resolved ${formatDate(b.resolvedAt)}${b.resolvedByName ? ` by ${b.resolvedByName}` : ""}. ${b.resolutionNote ?? ""}`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    })),
    updates: updates.map((u) => ({
      heading: `${formatDate(u.createdAt)}, ${u.authorName ?? "A former member"}${u.statusId ? `. Status: ${statusName(u.statusId)}` : ""}`,
      body: u.body,
    })),
    communications: communications.map((c) => ({
      heading: `${c.ref}, ${formatDate(c.occurredAt)}: ${c.subject}`,
      body: `${c.channel}. ${c.statusLabel}. Responsible: ${c.responsible}.\n${c.summary}`,
    })),
    decisions: decisions.map((d) => ({
      heading: `${d.ref}, ${formatDate(d.decided_on)}: ${d.title}`,
      body: `Decided by ${d.decided_by}.${d.description ? `\n${d.description}` : ""}`,
    })),
    tasks: tasks.map((t) => [
      `${t.ref}: ${t.title}`,
      t.ownerName,
      formatDate(t.dueDate),
      t.status,
    ]),
    history: changes.map((c) => [
      `${c.actor} ${c.change}`,
      formatDateTime(c.occurredAt),
    ]),
  };
}
