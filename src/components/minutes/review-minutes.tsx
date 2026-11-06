"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox, MemberOrCommitteePicker } from "@/components/ui/combobox";
import type { Assignee } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TextArea, TextField } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { formatDateWeekday } from "@/lib/dates";
import type {
  MinutesRecordRef,
  MinutesReviewData,
  MinutesSuggestionView,
} from "@/lib/minutes";
import {
  acceptMinutesSuggestions,
  rejectMinutesSuggestions,
  type AcceptOutcome,
} from "@/server/actions/minutes";

type Edit = {
  title: string;
  description: string;
  ownerId: string;
  dueDate: string;
  lead: string;
  categoryId: string;
};

type Problem = { message: string; fields: Record<string, string[]> };

const KIND_LABEL = { task: "Task", initiative: "Initiative" } as const;

function initialEdit(
  s: MinutesSuggestionView,
  committeeId: string,
  categoryId: string,
): Edit {
  return {
    title: s.title,
    description: s.description,
    ownerId: s.ownerMemberId ?? "",
    dueDate: s.dueDate ?? "",
    lead:
      s.kind === "initiative"
        ? s.ownerMemberId
          ? `member:${s.ownerMemberId}`
          : `committee:${committeeId}`
        : "",
    categoryId: s.kind === "initiative" ? categoryId : "",
  };
}

/** A created or similar record: initiatives link to their page, tasks (no page) show the ID. */
function RecordLine({ record }: { record: MinutesRecordRef }) {
  return (
    <>
      <RecordRef
        id={record.ref}
        href={
          record.type === "initiative"
            ? `/initiatives/${record.ref}`
            : undefined
        }
      />{" "}
      <span className="text-ink">{record.title}</span>
    </>
  );
}

/**
 * The review list for one set of minutes: every suggestion with accept, edit and reject, and
 * "Accept selected". Nothing is created until a person accepts: accepting runs the same
 * checks as the task and initiative forms, so an item missing what it needs (an owner, a
 * date) opens for editing with the reason instead of being created half-filled.
 */
export function ReviewMinutes({
  minutes,
  members,
  assignees,
  categories,
  fallbackCategoryId,
  canDecide,
}: {
  minutes: MinutesReviewData;
  members: { id: string; name: string }[];
  assignees: Assignee[];
  categories: { id: string; label: string }[];
  fallbackCategoryId: string;
  canDecide: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [edits, setEdits] = useState<Record<string, Edit>>(() =>
    Object.fromEntries(
      minutes.suggestions.map((s) => [
        s.id,
        initialEdit(s, minutes.committeeId, fallbackCategoryId),
      ]),
    ),
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<ReadonlySet<string>>(new Set());
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const [busy, setBusy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [rejecting, setRejecting] = useState<string | null>(null);

  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const pending = minutes.suggestions.filter((s) => s.status === "pending");
  const decided = minutes.suggestions.filter((s) => s.status !== "pending");
  const chosen = pending.filter((s) => selected.has(s.id));

  const setEdit = (id: string, patch: Partial<Edit>) =>
    setEdits((current) => ({
      ...current,
      [id]: { ...current[id]!, ...patch },
    }));
  const toggle = (set: ReadonlySet<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };

  async function accept(ids: string[]) {
    setBusy(true);
    setPageError(null);
    try {
      const result = await acceptMinutesSuggestions({
        minutesId: minutes.id,
        items: ids.map((id) => ({ suggestionId: id, ...edits[id]! })),
      });
      if (!result.ok) {
        setPageError(result.error.message);
        return;
      }
      applyOutcomes(result.data.outcomes);
    } catch {
      setPageError("Something went wrong. Nothing was changed; try again.");
    } finally {
      setBusy(false);
      setConfirmBatch(false);
    }
  }

  function applyOutcomes(outcomes: AcceptOutcome[]) {
    const created = outcomes.flatMap((o) => (o.ok ? [o.ref] : []));
    const failed = outcomes.filter((o) => !o.ok);
    setProblems((current) => {
      const next = { ...current };
      for (const o of outcomes) {
        if (o.ok) delete next[o.suggestionId];
        else
          next[o.suggestionId] = { message: o.message, fields: o.fieldErrors };
      }
      return next;
    });
    setSelected((current) => {
      const next = new Set(current);
      for (const o of outcomes) if (o.ok) next.delete(o.suggestionId);
      return next;
    });
    setEditing((current) => {
      const next = new Set(current);
      for (const o of outcomes) {
        if (o.ok) next.delete(o.suggestionId);
        else next.add(o.suggestionId);
      }
      return next;
    });
    if (created.length > 0)
      toast.show({
        title: `Created ${created.join(", ")}`,
        description:
          failed.length > 0
            ? `${failed.length} ${failed.length === 1 ? "item needs" : "items need"} attention.`
            : undefined,
      });
    router.refresh();
  }

  async function reject(id: string) {
    setBusy(true);
    setPageError(null);
    try {
      const result = await rejectMinutesSuggestions({
        minutesId: minutes.id,
        ids: [id],
      });
      if (!result.ok) {
        setPageError(result.error.message);
        return;
      }
      setSelected((current) => toggle(current, id, false));
      toast.show({ title: "Item rejected" });
      router.refresh();
    } catch {
      setPageError("Something went wrong. Nothing was changed; try again.");
    } finally {
      setBusy(false);
      setRejecting(null);
    }
  }

  const rejectingItem = pending.find((s) => s.id === rejecting);
  const duplicateCount = chosen.filter((s) => s.duplicates.length > 0).length;
  const taskCount = chosen.filter((s) => s.kind === "task").length;
  const initiativeCount = chosen.length - taskCount;

  return (
    <div className="flex flex-col gap-5">
      {pageError && (
        <p role="alert" className="text-table text-ink-danger">
          {pageError}
        </p>
      )}

      <Panel aria-labelledby="minutes-review">
        <PanelHeading
          id="minutes-review"
          aside={
            <span data-testid="minutes-pending-count" className="tabular-nums">
              {pending.length} to review
            </span>
          }
        >
          Suggested action items
        </PanelHeading>
        {pending.length === 0 ? (
          <EmptyState
            title={
              minutes.suggestions.length === 0
                ? "No action items were found"
                : "Everything has been decided"
            }
          >
            {minutes.suggestions.length === 0
              ? "The minutes don't record anything assigned or agreed. Add any by hand with New."
              : "Accepted items are listed below with the records they became."}
          </EmptyState>
        ) : (
          <>
            {canDecide ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                <Checkbox
                  label="Select all"
                  checked={chosen.length === pending.length}
                  onCheckedChange={(on) =>
                    setSelected(
                      on ? new Set(pending.map((s) => s.id)) : new Set(),
                    )
                  }
                />
                <Button
                  variant="primary"
                  disabled={busy || chosen.length === 0}
                  onClick={() => setConfirmBatch(true)}
                >
                  Accept selected ({chosen.length})
                </Button>
              </div>
            ) : (
              <p className="border-b border-line px-4 py-3 text-table text-ink-muted sm:px-5">
                You can read these items. Only members who log records can
                accept or reject them.
              </p>
            )}
            <ul className="divide-y divide-line">
              {pending.map((s) => {
                const edit = edits[s.id]!;
                const open = editing.has(s.id);
                const problem = problems[s.id];
                const field = (name: string) => problem?.fields[name]?.[0];
                const ownerName =
                  (edit.ownerId && memberName.get(edit.ownerId)) || null;
                return (
                  <li
                    key={s.id}
                    data-testid="suggestion"
                    data-kind={s.kind}
                    className="flex flex-col gap-3 px-4 py-4 sm:px-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {canDecide ? (
                          <Checkbox
                            label={
                              <span className="font-semibold">
                                {edit.title || s.title}
                              </span>
                            }
                            checked={selected.has(s.id)}
                            disabled={busy}
                            onCheckedChange={(on) =>
                              setSelected((c) => toggle(c, s.id, on))
                            }
                          />
                        ) : (
                          <p className="font-semibold text-ink">{s.title}</p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-control bg-surface-sunken px-2 py-0.5 text-caption font-semibold text-ink-muted">
                        {KIND_LABEL[s.kind]}
                      </span>
                    </div>

                    {!open && (
                      <dl className="grid gap-x-4 gap-y-1 text-table sm:grid-cols-[max-content_1fr]">
                        <dt className="text-ink-muted">
                          {s.kind === "task" ? "Owner" : "Lead"}
                        </dt>
                        <dd className="text-ink">
                          {s.kind === "task"
                            ? (ownerName ?? (
                                <span className="text-ink-muted">
                                  {s.ownerText
                                    ? `Named in the minutes: ${s.ownerText}. Choose a member when accepting.`
                                    : "No one named. Choose an owner when accepting."}
                                </span>
                              ))
                            : (assignees.find((a) => a.id === edit.lead)
                                ?.name ?? "")}
                        </dd>
                        <dt className="text-ink-muted">
                          {s.kind === "task" ? "Due" : "Target"}
                        </dt>
                        <dd className="text-ink">
                          {edit.dueDate ? (
                            formatDateWeekday(edit.dueDate)
                          ) : (
                            <span className="text-ink-muted">
                              No date given. Choose one when accepting.
                            </span>
                          )}
                        </dd>
                        {edit.description && (
                          <>
                            <dt className="text-ink-muted">Details</dt>
                            <dd className="text-ink">{edit.description}</dd>
                          </>
                        )}
                      </dl>
                    )}

                    {open && (
                      <div className="flex flex-col gap-3 rounded-control border border-line bg-surface-sunken p-3">
                        <TextField
                          label="Title"
                          required
                          value={edit.title}
                          maxLength={200}
                          onChange={(e) =>
                            setEdit(s.id, { title: e.target.value })
                          }
                          error={field("title")}
                        />
                        <TextArea
                          label={
                            s.kind === "initiative"
                              ? "Description and objectives"
                              : "Details"
                          }
                          required={s.kind === "initiative"}
                          rows={3}
                          value={edit.description}
                          onChange={(e) =>
                            setEdit(s.id, { description: e.target.value })
                          }
                          error={field("description")}
                        />
                        {s.kind === "task" ? (
                          <Combobox
                            label="Owner"
                            required
                            options={members.map((m) => ({
                              value: m.id,
                              label: m.name,
                            }))}
                            value={edit.ownerId || null}
                            onValueChange={(id) =>
                              setEdit(s.id, { ownerId: id ?? "" })
                            }
                            placeholder="Search members"
                            hint={
                              !edit.ownerId && s.ownerText
                                ? `The minutes name “${s.ownerText}”.`
                                : undefined
                            }
                            error={field("ownerId")}
                          />
                        ) : (
                          <MemberOrCommitteePicker
                            label="Lead"
                            required
                            assignees={assignees}
                            value={edit.lead || null}
                            onValueChange={(id) =>
                              setEdit(s.id, { lead: id ?? "" })
                            }
                            hint={
                              !edit.lead.startsWith("member:") && s.ownerText
                                ? `The minutes name “${s.ownerText}”. The committee leads it unless you choose someone.`
                                : "The committee backs it as a supporter."
                            }
                            error={field("lead")}
                          />
                        )}
                        <DatePicker
                          label={
                            s.kind === "task"
                              ? "Due date"
                              : "Target completion date"
                          }
                          required
                          value={edit.dueDate || null}
                          onValueChange={(day) =>
                            setEdit(s.id, { dueDate: day ?? "" })
                          }
                          error={field("dueDate")}
                        />
                        {s.kind === "initiative" && (
                          <Select
                            label="Category"
                            required
                            placeholder="Choose a category"
                            value={edit.categoryId}
                            onValueChange={(id) =>
                              setEdit(s.id, { categoryId: id })
                            }
                            options={categories.map((c) => ({
                              value: c.id,
                              label: c.label,
                            }))}
                            error={field("categoryId")}
                          />
                        )}
                      </div>
                    )}

                    {problem && (
                      <p role="alert" className="text-table text-ink-danger">
                        {Object.keys(problem.fields).length > 0
                          ? "This item wasn't created. Complete the highlighted fields, then accept it again."
                          : problem.message}
                      </p>
                    )}

                    {s.sourceExcerpt && (
                      <blockquote className="border-l-2 border-line-strong pl-3 text-caption text-ink-muted">
                        <span className="sr-only">From the minutes: </span>
                        {s.sourceExcerpt}
                      </blockquote>
                    )}

                    {s.duplicates.length > 0 && (
                      <div
                        data-testid="duplicate-warning"
                        className="flex flex-col gap-1 rounded-control border border-line bg-status-attention-tint px-3 py-2"
                      >
                        <StatusBadge
                          kind="attention"
                          label="Possible duplicate"
                          bare
                        />
                        <ul className="text-table">
                          {s.duplicates.map((d) => (
                            <li key={`${d.type}-${d.ref}`}>
                              <RecordLine record={d} />{" "}
                              <span className="text-ink-muted">
                                ({d.type === "task" ? "task" : "initiative"},{" "}
                                {d.statusLabel})
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="text-caption text-ink-muted">
                          Accept it anyway if it is a different piece of work.
                        </p>
                      </div>
                    )}

                    {canDecide && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy}
                          onClick={() => void accept([s.id])}
                          aria-label={`Accept ${edit.title || s.title}`}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          aria-expanded={open}
                          onClick={() =>
                            setEditing((c) => toggle(c, s.id, !open))
                          }
                          aria-label={`${open ? "Done editing" : "Edit"} ${edit.title || s.title}`}
                        >
                          {open ? "Done editing" : "Edit"}
                        </Button>
                        <Button
                          size="sm"
                          variant="quiet"
                          disabled={busy}
                          onClick={() => setRejecting(s.id)}
                          aria-label={`Reject ${edit.title || s.title}`}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Panel>

      {decided.length > 0 && (
        <Panel aria-labelledby="minutes-decided">
          <PanelHeading
            id="minutes-decided"
            aside={<span className="tabular-nums">{decided.length}</span>}
          >
            Decided
          </PanelHeading>
          <ul className="divide-y divide-line">
            {decided.map((s) => (
              <li
                key={s.id}
                data-testid="decided"
                data-status={s.status}
                className="flex flex-col gap-1 px-4 py-3 text-table sm:px-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {s.status === "accepted" ? (
                    <StatusBadge kind="done" label="Accepted" size="sm" />
                  ) : (
                    <StatusBadge
                      kind="discontinued"
                      label="Rejected"
                      size="sm"
                    />
                  )}
                  <span className="text-caption text-ink-muted">
                    {KIND_LABEL[s.kind]}
                  </span>
                </div>
                {s.created ? (
                  <p>
                    <RecordLine record={s.created} />
                  </p>
                ) : (
                  <p className="text-ink">{s.title}</p>
                )}
                {s.status === "accepted" && !s.created && (
                  <p className="text-caption text-ink-muted">
                    The record is private to its owner or no longer exists.
                  </p>
                )}
                {s.decidedByName && (
                  <p className="text-caption text-ink-muted">
                    {s.status === "accepted" ? "Accepted" : "Rejected"} by{" "}
                    {s.decidedByName}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Dialog
        open={confirmBatch}
        onOpenChange={(next) => !busy && setConfirmBatch(next)}
        title={`Create ${chosen.length} ${chosen.length === 1 ? "record" : "records"}?`}
        description={[
          taskCount > 0 && `${taskCount} ${taskCount === 1 ? "task" : "tasks"}`,
          initiativeCount > 0 &&
            `${initiativeCount} ${initiativeCount === 1 ? "initiative" : "initiatives"}`,
        ]
          .filter(Boolean)
          .join(" and ")}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirmBatch(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void accept(chosen.map((s) => s.id))}
            >
              {busy ? "Creating..." : "Create records"}
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-1 pb-2 text-table">
          {chosen.map((s) => (
            <li key={s.id}>
              {KIND_LABEL[s.kind]}: {edits[s.id]?.title || s.title}
            </li>
          ))}
        </ul>
        {duplicateCount > 0 && (
          <p className="pb-2 text-table text-ink-muted">
            {duplicateCount}{" "}
            {duplicateCount === 1 ? "item looks" : "items look"} like records
            that already exist.
          </p>
        )}
        <p className="pb-2 text-caption text-ink-muted">
          Items missing an owner or a date stay here for you to complete.
        </p>
      </Dialog>

      <Dialog
        open={rejecting !== null}
        onOpenChange={(next) => !busy && !next && setRejecting(null)}
        title="Reject this item?"
        description={`Nothing is created from “${rejectingItem?.title ?? ""}”. A rejection can't be undone.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setRejecting(null)}
            >
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => rejecting && void reject(rejecting)}
            >
              {busy ? "Rejecting..." : "Reject item"}
            </Button>
          </>
        }
      />
    </div>
  );
}

/** A small link used by the committee tab and the page header. */
export function MinutesLink({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={`/minutes/${id}`}
      className="font-medium text-ink-link hover:underline"
    >
      {children}
    </Link>
  );
}
