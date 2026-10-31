// The autosave rules of the notebook (task 6.3), kept free of React so they can be tested:
// what counts as a change, when a brand-new note is worth saving, and what the indicator says.

export type NoteValues = { title: string; body: string };

/** The indicator beside a note: Saving while a change waits or is on its way, then Saved. */
export type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

export const SAVE_DELAY_MS = 800;

export function sameNote(a: NoteValues, b: NoteValues): boolean {
  return a.title === b.title && a.body === b.body;
}

/**
 * Whether the latest text needs saving. A note that was never saved is created only once it
 * has something in it, so opening "New note" and walking away leaves nothing behind.
 */
export function needsSave(
  latest: NoteValues,
  saved: NoteValues | null,
  hasId: boolean,
): boolean {
  if (saved && sameNote(latest, saved)) return false;
  if (!hasId && latest.title.trim() === "" && latest.body.trim() === "")
    return false;
  return true;
}

export function saveLabel(state: SaveState): string {
  switch (state.kind) {
    case "idle":
      return "";
    case "saving":
      return "Saving";
    case "saved":
      return "Saved";
    case "error":
      return "Not saved";
  }
}
