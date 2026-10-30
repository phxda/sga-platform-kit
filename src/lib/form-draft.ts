// Local draft storage for the form engine (task 2.4). Drafts live in the browser only.

export type DraftValues = Record<string, unknown>;

const PREFIX = "sga:draft:";

export function draftKey(formId: string, recordId?: string | null) {
  return `${PREFIX}${formId}:${recordId ?? "new"}`;
}

export function readDraft(key: string): DraftValues | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as DraftValues)
      : null;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, values: DraftValues) {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

export function sameValues(a: DraftValues, b: DraftValues) {
  return JSON.stringify(a) === JSON.stringify(b);
}
