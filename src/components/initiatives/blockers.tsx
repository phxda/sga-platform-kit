"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextArea } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { cx } from "@/lib/cx";
import { formatDateShort } from "@/lib/dates";
import { addBlocker, updateBlocker } from "@/server/actions/initiative-page";
import type { BlockerItem } from "@/server/queries/initiatives";
import { InlineEdit } from "./inline-edit";

function AddBlocker({ initiativeId }: { initiativeId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [support, setSupport] = useState("");
  const [flag, setFlag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function reset() {
    setDescription("");
    setSupport("");
    setFlag(false);
    setError(null);
  }

  if (!open)
    return (
      <div className="px-4 py-3 sm:px-5">
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          Add blocker
        </Button>
      </div>
    );

  return (
    <form
      aria-label="Add blocker"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await addBlocker({
            initiativeId,
            description,
            supportNeeded: support,
            needsLeadershipAttention: flag,
          });
          if (!result.ok) return setError(result.error.message);
          reset();
          setOpen(false);
          router.refresh();
        });
      }}
      className="flex flex-col gap-3 px-4 py-3 sm:max-w-xl sm:px-5"
    >
      <TextArea
        label="What is in the way?"
        rows={2}
        autoFocus
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <TextArea
        label="Support needed"
        rows={2}
        hint="Who could unblock it, and what would they do?"
        value={support}
        onChange={(e) => setSupport(e.target.value)}
      />
      <Checkbox
        label="Needs Leadership attention"
        hint="Shows on the dashboard's Needs attention list."
        checked={flag}
        onCheckedChange={setFlag}
      />
      {error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={pending || !description.trim()}
        >
          Add blocker
        </Button>
        <Button
          size="sm"
          variant="quiet"
          onClick={() => {
            reset();
            setOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function BlockerCard({
  blocker,
  canEdit,
}: {
  blocker: BlockerItem;
  canEdit: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const resolved = blocker.resolvedAt !== null;

  function change(
    patch: { needsLeadershipAttention?: boolean; resolved?: boolean },
    title: string,
    undo: typeof patch,
  ) {
    start(async () => {
      const result = await updateBlocker({ id: blocker.id, ...patch });
      if (!result.ok) return setError(result.error.message);
      setError(null);
      router.refresh();
      toast.show({
        title,
        onUndo: async () => {
          await updateBlocker({ id: blocker.id, ...undo });
          router.refresh();
        },
      });
    });
  }

  const flagged = blocker.needsLeadershipAttention && !resolved;
  return (
    <li
      data-testid="blocker"
      className={cx(
        "rounded-panel border border-line bg-surface px-4 py-3",
        flagged && "border-l-[3px] border-l-status-attention",
      )}
    >
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table">
        {resolved ? (
          <StatusBadge kind="done" label="Resolved" size="sm" />
        ) : flagged ? (
          <StatusBadge
            kind="attention"
            label="Needs Leadership attention"
            size="sm"
          />
        ) : (
          <StatusBadge kind="paused" label="Open" size="sm" />
        )}
        <span className="text-ink-muted">
          {resolved
            ? `Resolved ${formatDateShort(blocker.resolvedAt!)}${blocker.resolvedByName ? ` by ${blocker.resolvedByName}` : ""}`
            : `Open since ${formatDateShort(blocker.raisedAt)}${blocker.raisedByName ? `, raised by ${blocker.raisedByName}` : ""}`}
        </span>
      </p>
      <InlineEdit
        label="blocker"
        canEdit={canEdit}
        initial={blocker.description}
        className="mt-1.5"
        display={
          <p className="max-w-[68ch] text-body whitespace-pre-line text-ink">
            {blocker.description}
          </p>
        }
        editor={({ value, set, error: fieldError }) => (
          <TextArea
            label="What is in the way?"
            rows={3}
            autoFocus
            value={value}
            onChange={(e) => set(e.target.value)}
            error={fieldError("description")}
          />
        )}
        save={(value) => updateBlocker({ id: blocker.id, description: value })}
        savedMessage="Blocker saved"
      />
      <InlineEdit
        label="support needed"
        canEdit={canEdit}
        initial={blocker.supportNeeded ?? ""}
        display={
          <p className="max-w-[68ch] text-table whitespace-pre-line text-ink-muted">
            {blocker.supportNeeded
              ? `Support needed: ${blocker.supportNeeded}`
              : "Support needed: not said yet."}
          </p>
        }
        editor={({ value, set }) => (
          <TextArea
            label="Support needed"
            rows={2}
            autoFocus
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        )}
        save={(value) =>
          updateBlocker({ id: blocker.id, supportNeeded: value })
        }
        savedMessage="Support needed saved"
      />
      {error && (
        <p role="alert" className="mt-2 text-table text-ink-danger">
          {error}
        </p>
      )}
      {canEdit && (
        <div className="mt-2 flex flex-wrap gap-2">
          {!resolved && (
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                change(
                  {
                    needsLeadershipAttention: !blocker.needsLeadershipAttention,
                  },
                  blocker.needsLeadershipAttention
                    ? "Flag removed"
                    : "Flagged for Leadership",
                  {
                    needsLeadershipAttention: blocker.needsLeadershipAttention,
                  },
                )
              }
            >
              {blocker.needsLeadershipAttention
                ? "Remove Leadership flag"
                : "Flag for Leadership"}
            </Button>
          )}
          <Button
            size="sm"
            variant="quiet"
            disabled={pending}
            onClick={() =>
              change(
                { resolved: !resolved },
                resolved ? "Blocker reopened" : "Blocker resolved",
                { resolved },
              )
            }
          >
            {resolved ? "Reopen" : "Mark resolved"}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Blockers and support needed, with the "needs Leadership attention" flag. */
export function Blockers({
  initiativeId,
  blockers,
  canEdit,
}: {
  initiativeId: string;
  blockers: BlockerItem[];
  canEdit: boolean;
}) {
  const [showResolved, setShowResolved] = useState(false);
  const open = blockers.filter((b) => !b.resolvedAt);
  const resolved = blockers.filter((b) => b.resolvedAt);
  return (
    <Panel aria-labelledby="blockers">
      <PanelHeading
        id="blockers"
        aside={<span className="tabular-nums">{open.length} open</span>}
      >
        Blockers and support needed
      </PanelHeading>
      {open.length === 0 && (
        <p className="px-4 pt-3 text-table text-ink-muted sm:px-5">
          Nothing is in the way. Add a blocker when something stalls this, and
          flag it if Leadership should step in.
        </p>
      )}
      {open.length > 0 && (
        <ul className="flex flex-col gap-3 px-4 pt-3 sm:px-5">
          {open.map((b) => (
            <BlockerCard key={b.id} blocker={b} canEdit={canEdit} />
          ))}
        </ul>
      )}
      {resolved.length > 0 && (
        <div className="px-4 pt-3 sm:px-5">
          <button
            type="button"
            aria-expanded={showResolved}
            onClick={() => setShowResolved((v) => !v)}
            className="text-table font-medium text-ink-link hover:underline"
          >
            {showResolved ? "Hide" : "Show"} {resolved.length} resolved
          </button>
          {showResolved && (
            <ul className="mt-3 flex flex-col gap-3">
              {resolved.map((b) => (
                <BlockerCard key={b.id} blocker={b} canEdit={canEdit} />
              ))}
            </ul>
          )}
        </div>
      )}
      {canEdit ? (
        <AddBlocker initiativeId={initiativeId} />
      ) : (
        <div className="pb-3" />
      )}
    </Panel>
  );
}
