"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TextArea, TextField } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { Tabs } from "@/components/ui/tabs";
import { formatDate } from "@/lib/dates";
import {
  needsSave,
  SAVE_DELAY_MS,
  sameNote,
  saveLabel,
  type NoteValues,
  type SaveState,
} from "@/lib/notebook-autosave";
import {
  NOTEBOOK_BODY_MAX,
  NOTEBOOK_TITLE_MAX,
  type NotebookVisibility,
} from "@/lib/schemas/notebook";
import {
  deleteNotebookEntry,
  saveNotebookEntry,
} from "@/server/actions/notebook";
import type {
  NotebookEntry,
  SharedNotebookEntry,
} from "@/server/queries/notebook";

type Item = {
  /** Stable across renders: the saved id, or a local key for a note not saved yet. */
  key: string;
  id: string | null;
  visibility: NotebookVisibility;
  title: string;
  body: string;
};

/** What each tab's notes are for: who can read them. */
const TAB_COPY: Record<
  NotebookVisibility,
  { label: string; blurb: string; empty: string }
> = {
  personal: {
    label: "Personal",
    blurb:
      "Only you can read these notes. SGA Leadership cannot see them, and they are left out of search and every report and export.",
    empty: "No personal notes yet.",
  },
  shared: {
    label: "Shared",
    blurb: "These notes are visible to you and to SGA Leadership.",
    empty: "No shared notes yet.",
  },
};

let localKeys = 0;

/**
 * The notebook (spec, Personal Workspace): Personal notes only their owner reads, Shared
 * notes Leadership reads too. Every note autosaves a moment after the last keystroke, on
 * leaving the field and when the tab is hidden; the indicator beside it says Saving, then
 * Saved. Leadership also sees other members' shared notes, read-only, on the Shared tab.
 */
export function Notebook({
  entries,
  sharedByOthers,
}: {
  entries: NotebookEntry[];
  /** Other members' shared notes; null when this member may not read them. */
  sharedByOthers: SharedNotebookEntry[] | null;
}) {
  const [items, setItems] = useState<Item[]>(() =>
    entries.map((e) => ({
      key: e.id,
      id: e.id,
      visibility: e.visibility,
      title: e.title,
      body: e.body,
    })),
  );
  // What the editors last held, so switching tabs (which unmounts a tab's editors) brings a
  // note back as typed, not as last loaded.
  const [latest] = useState(
    () => new Map<string, NoteValues & { id: string | null }>(),
  );

  const add = useCallback((visibility: NotebookVisibility) => {
    const key = `new-${++localKeys}`;
    setItems((current) => [
      { key, id: null, visibility, title: "", body: "" },
      ...current,
    ]);
  }, []);
  const remove = useCallback(
    (key: string) => {
      latest.delete(key);
      setItems((current) => current.filter((i) => i.key !== key));
    },
    [latest],
  );

  const tab = (visibility: NotebookVisibility) => {
    const copy = TAB_COPY[visibility];
    const mine = items.filter((i) => i.visibility === visibility);
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[68ch] text-table text-ink-muted">{copy.blurb}</p>
          <Button size="sm" variant="secondary" onClick={() => add(visibility)}>
            New {visibility} note
          </Button>
        </div>
        {mine.length === 0 && (
          <p className="text-table text-ink-muted">{copy.empty}</p>
        )}
        <ul className="flex flex-col gap-4">
          {mine.map((item) => (
            <li key={item.key}>
              <NoteEditor
                item={item}
                latest={latest}
                onRemoved={() => remove(item.key)}
              />
            </li>
          ))}
        </ul>
        {visibility === "shared" && sharedByOthers && (
          <SharedByOthers entries={sharedByOthers} />
        )}
      </div>
    );
  };

  return (
    <Panel aria-labelledby="notebook">
      <PanelHeading id="notebook">Notebook</PanelHeading>
      <div className="px-4 pb-5 sm:px-5">
        <Tabs
          label="Notebook"
          items={[
            { value: "personal", label: "Personal", content: tab("personal") },
            { value: "shared", label: "Shared", content: tab("shared") },
          ]}
        />
      </div>
    </Panel>
  );
}

function NoteEditor({
  item,
  latest,
  onRemoved,
}: {
  item: Item;
  latest: Map<string, NoteValues & { id: string | null }>;
  onRemoved: () => void;
}) {
  // A note that was typed in before its tab was left comes back as typed.
  const start = latest.get(item.key) ?? item;
  const [title, setTitle] = useState(start.title);
  const [body, setBody] = useState(start.body);
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const [confirming, setConfirming] = useState(false);

  const idRef = useRef<string | null>(start.id);
  // What the server holds; null for a note that has never been saved.
  const savedRef = useRef<NoteValues | null>(
    item.id ? { title: item.title, body: item.body } : null,
  );
  const typedRef = useRef<NoteValues>({ title: start.title, body: start.body });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const again = useRef(false);
  const deleted = useRef(false);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (deleted.current) return;
    if (inFlight.current) {
      // One save at a time, in order: the running save goes round again when it returns.
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        again.current = false;
        const sending = { ...typedRef.current };
        if (!needsSave(sending, savedRef.current, idRef.current !== null)) {
          setState((s) => (s.kind === "saving" ? { kind: "saved" } : s));
          continue;
        }
        setState({ kind: "saving" });
        const result = await saveNotebookEntry(
          idRef.current
            ? { mode: "update", id: idRef.current, ...sending }
            : { mode: "create", visibility: item.visibility, ...sending },
        );
        if (!result.ok) {
          setState({ kind: "error", message: result.error.message });
          return;
        }
        idRef.current = result.data.id;
        savedRef.current = sending;
        const entry = latest.get(item.key);
        if (entry) entry.id = result.data.id;
        if (deleted.current) {
          // Deleted while this save was on its way: it created the row, so remove it.
          await deleteNotebookEntry({ id: result.data.id });
          return;
        }
        if (!again.current && !sameNote(typedRef.current, sending)) {
          again.current = true;
        }
        if (!again.current) setState({ kind: "saved" });
      } while (again.current);
    } finally {
      inFlight.current = false;
    }
  }, [item.key, item.visibility, latest]);

  function changed(next: NoteValues) {
    typedRef.current = next;
    latest.set(item.key, { ...next, id: idRef.current });
    if (!needsSave(next, savedRef.current, idRef.current !== null)) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!inFlight.current)
        setState(savedRef.current ? { kind: "saved" } : { kind: "idle" });
      return;
    }
    // Waiting to be saved counts as Saving: nothing more is asked of the person.
    setState({ kind: "saving" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }

  // Save what is pending when the tab is hidden or the page closes, and on unmount.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  async function confirmDelete() {
    deleted.current = true;
    if (timer.current) clearTimeout(timer.current);
    // A note being created right now is deleted as soon as its id comes back (see flush).
    if (idRef.current && !inFlight.current)
      await deleteNotebookEntry({ id: idRef.current });
    onRemoved();
  }

  const label = saveLabel(state);
  return (
    <div
      role="group"
      aria-label={`${item.visibility === "shared" ? "Shared" : "Personal"} note`}
      className="flex flex-col gap-3 rounded-panel border border-line bg-surface-sunken p-3 sm:p-4"
    >
      <TextField
        label="Title"
        value={title}
        maxLength={NOTEBOOK_TITLE_MAX}
        autoFocus={item.id === null}
        onChange={(e) => {
          setTitle(e.target.value);
          changed({ title: e.target.value, body });
        }}
        onBlur={() => void flush()}
      />
      <TextArea
        label="Note"
        rows={5}
        value={body}
        maxLength={NOTEBOOK_BODY_MAX}
        onChange={(e) => {
          setBody(e.target.value);
          changed({ title, body: e.target.value });
        }}
        onBlur={() => void flush()}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          role="status"
          aria-live="polite"
          data-testid="note-save-state"
          className={
            state.kind === "error"
              ? "text-table font-medium text-ink-danger"
              : "text-table text-ink-muted"
          }
        >
          {label}
          {state.kind === "error" && (
            <>
              {" "}
              <span className="font-normal">{state.message}</span>{" "}
              <button
                type="button"
                onClick={() => void flush()}
                className="font-medium text-ink-link hover:underline"
              >
                Try again
              </button>
            </>
          )}
        </p>
        {confirming ? (
          <span className="flex items-center gap-2">
            <span className="text-table text-ink">Delete this note?</span>
            <Button
              size="sm"
              variant="danger"
              onClick={() => void confirmDelete()}
            >
              Delete note
            </Button>
            <Button
              size="sm"
              variant="quiet"
              onClick={() => setConfirming(false)}
            >
              Keep
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="quiet" onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}

/** Leadership: shared notes written by other members, to read. */
function SharedByOthers({ entries }: { entries: SharedNotebookEntry[] }) {
  return (
    <section aria-labelledby="shared-by-others" className="flex flex-col gap-3">
      <h3
        id="shared-by-others"
        className="font-display text-lead font-semibold text-ink"
      >
        Shared by other members
      </h3>
      {entries.length === 0 ? (
        <p className="text-table text-ink-muted">
          No other member has shared a note yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {entries.map((e) => (
            <li
              key={e.id}
              data-testid="shared-note"
              className="rounded-panel border border-line bg-surface p-3 sm:p-4"
            >
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-table text-ink-muted">
                <span className="font-semibold text-ink">
                  {e.title || "Untitled note"}
                </span>
                <span>
                  {e.ownerName}, {formatDate(e.updatedAt)}
                </span>
              </p>
              <p className="mt-2 text-body break-words whitespace-pre-wrap text-ink">
                {e.body}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
