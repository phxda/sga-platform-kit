"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { RecordForm } from "@/components/forms/record-form";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Select } from "@/components/ui/select";
import { isClosedKind, type StatusChoice } from "@/lib/initiative-page";
import { asFormValues } from "@/lib/schemas/directory";
import { progressUpdateSchema } from "@/lib/schemas/initiative-page";
import { postProgressUpdate } from "@/server/actions/initiative-page";

type Values = {
  initiativeId: string;
  body: string;
  statusId: string;
  outcomeId: string;
  outcomeExplanation: string;
  addNextAction: boolean;
  nextActionTitle: string;
  nextActionOwnerId: string;
  nextActionDueDate: string;
};

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest("[role=listbox],[role=combobox],[role=menu]") !== null
  );
}

type PostUpdateProps = {
  initiativeId: string;
  statusId: string;
  /** The statuses this person may pick (statusChoices). */
  statuses: StatusChoice[];
  /** Every status, for the schema's kind lookups. */
  allStatuses: StatusChoice[];
  outcomes: { id: string; label: string }[];
  members: { id: string; name: string }[];
  meId: string | null;
};

/**
 * "Post update": one text box, a status (the current one unless changed) and an optional
 * next action, saved in one step. The text becomes the progress summary. `U` anywhere on
 * the page puts the cursor in the box.
 */
export function PostUpdate(props: PostUpdateProps) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  // A fresh form after each post, so the draft and baseline start empty again.
  const [round, setRound] = useState(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== "u") return;
      if (isTyping(event.target) || document.querySelector("[role=dialog]"))
        return;
      const textarea = box.current?.querySelector("textarea");
      if (!textarea) return;
      event.preventDefault();
      textarea.scrollIntoView({ block: "center" });
      textarea.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section
      aria-labelledby="post-update"
      ref={box}
      className="rounded-panel border border-line bg-surface px-4 py-4 sm:px-5"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2
          id="post-update"
          className="font-display text-lead font-semibold tracking-[-0.005em] text-ink"
        >
          Post update
        </h2>
        <span className="text-caption text-ink-muted">
          <Kbd>U</Kbd>
        </span>
      </div>
      <PostUpdateForm
        key={round}
        {...props}
        onPosted={() => {
          setRound((r) => r + 1);
          router.refresh();
        }}
      />
    </section>
  );
}

/**
 * The composer's form on its own, for the initiative page and the +New sheet. Key it by
 * initiative (and by post) so each starts from that initiative's status.
 */
export function PostUpdateForm({
  initiativeId,
  statusId,
  statuses,
  allStatuses,
  outcomes,
  members,
  meId,
  onPosted,
  onCancel,
  stickyActions = false,
}: PostUpdateProps & {
  onPosted: () => void;
  onCancel?: () => void;
  stickyActions?: boolean;
}) {
  const schema = useMemo(
    () =>
      asFormValues<Values>(
        progressUpdateSchema({
          statuses: allStatuses,
          currentStatusId: statusId,
        }),
      ),
    [allStatuses, statusId],
  );

  const defaults: Values = {
    initiativeId,
    body: "",
    statusId,
    outcomeId: "",
    outcomeExplanation: "",
    addNextAction: false,
    nextActionTitle: "",
    nextActionOwnerId: meId ?? "",
    nextActionDueDate: "",
  };

  return (
    <RecordForm
      formId="progress-update"
      recordId={initiativeId}
      schema={schema}
      defaultValues={defaults}
      onSave={(values) => postProgressUpdate(values)}
      onSaved={onPosted}
      onCancel={onCancel}
      stickyActions={stickyActions}
      savedMessage="Update posted"
      submitLabel="Post update"
    >
      {(form) => {
        const v = form.values;
        const kind = allStatuses.find((s) => s.id === v.statusId)?.kind;
        const closing = v.statusId !== statusId && isClosedKind(kind);
        return (
          <>
            <TextArea
              label="What changed?"
              rows={3}
              placeholder="Met with the library; they agree if overnight security is funded."
              hint="This becomes the current progress summary."
              {...form.field("body")}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Status"
                value={v.statusId}
                onValueChange={(id) => form.setValue("statusId", id)}
                options={statuses.map((s) => ({
                  value: s.id,
                  label: s.label,
                }))}
                error={form.error("statusId")}
              />
            </div>
            {closing && (
              <div className="flex flex-col gap-4">
                <Select
                  label="Outcome"
                  required
                  placeholder="Choose an outcome"
                  value={v.outcomeId}
                  onValueChange={(id) => form.setValue("outcomeId", id)}
                  options={outcomes.map((o) => ({
                    value: o.id,
                    label: o.label,
                  }))}
                  error={form.error("outcomeId")}
                />
                <TextArea
                  label="Outcome explanation"
                  required
                  rows={2}
                  hint="What was delivered, and how did it go?"
                  {...form.field("outcomeExplanation")}
                />
              </div>
            )}
            <Checkbox
              label="Add a next action"
              checked={v.addNextAction}
              onCheckedChange={(checked) =>
                form.setValue("addNextAction", checked)
              }
            />
            {v.addNextAction && (
              <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <TextField
                  label="Next action"
                  maxLength={200}
                  {...form.field("nextActionTitle")}
                />
                <Select
                  label="Responsible"
                  placeholder="Choose a member"
                  value={v.nextActionOwnerId}
                  onValueChange={(id) => form.setValue("nextActionOwnerId", id)}
                  options={members.map((m) => ({
                    value: m.id,
                    label: m.name,
                  }))}
                  error={form.error("nextActionOwnerId")}
                />
                <DatePicker
                  label="Due date"
                  value={v.nextActionDueDate || null}
                  onValueChange={(day) =>
                    form.setValue("nextActionDueDate", day ?? "")
                  }
                  error={form.error("nextActionDueDate")}
                />
              </div>
            )}
          </>
        );
      }}
    </RecordForm>
  );
}
