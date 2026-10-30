// The six record types that can be linked to each other (ARCHITECTURE.md `record_links`).
// Client-safe: no server imports.

export const RECORD_TYPES = [
  "initiative",
  "communication",
  "decision",
  "document",
  "contact",
  "department",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  initiative: "Initiative",
  communication: "Communication",
  decision: "Decision",
  document: "Document",
  contact: "Contact",
  department: "Department",
};

export const RECORD_TYPE_PLURALS: Record<RecordType, string> = {
  initiative: "Initiatives",
  communication: "Communications",
  decision: "Decisions",
  document: "Documents",
  contact: "Contacts",
  department: "Departments",
};

/** Record ID prefixes. Documents have no human ID: they are found by title. */
export const REF_PREFIXES: Record<string, RecordType> = {
  INI: "initiative",
  COM: "communication",
  DEC: "decision",
  CON: "contact",
  DEP: "department",
};

/** Page for a record, or null when it has none (documents open their file or link instead). */
export function recordHref(
  type: RecordType,
  ref: string | null,
): string | null {
  if (!ref) return null;
  switch (type) {
    case "initiative":
      return `/initiatives/${ref}`;
    case "communication":
      return `/communications/${ref}`;
    case "decision":
      return `/decisions/${ref}`;
    case "contact":
      return `/contacts/${ref}`;
    case "department":
      return `/departments/${ref}`;
    default:
      return null;
  }
}

/** "com-108", "COM-0108" or " COM108 " -> { type: "communication", ref: "COM-0108" }; else null. */
export function parseRecordRef(
  text: string,
): { type: RecordType; ref: string } | null {
  const match = /^\s*([a-z]{3})\s*-?\s*(\d{1,9})\s*$/i.exec(text);
  if (!match) return null;
  const prefix = match[1].toUpperCase();
  const type = REF_PREFIXES[prefix];
  if (!type) return null;
  return { type, ref: `${prefix}-${match[2].padStart(4, "0")}` };
}
