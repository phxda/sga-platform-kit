// The +New menu (task 4.1): what it offers, the letter after `N` that opens each action,
// who may use it, and which record on screen it pre-links. Client-safe: no server imports.

import { can, type Access, type Capability } from "@/lib/permissions";
import { parseRecordRef, type RecordType } from "@/lib/record-types";

export const QUICK_ACTION_KEYS = [
  "initiative",
  "communication",
  "contact",
  "decision",
  "update",
  "follow-up",
  "meeting",
  "document",
  "minutes",
] as const;
export type QuickActionKey = (typeof QUICK_ACTION_KEYS)[number];

export type QuickAction = {
  key: QuickActionKey;
  label: string;
  /** Second key of the `N` then letter shortcut. */
  letter: string;
  /** One line under the label in the menu. */
  hint: string;
  /** Any one of these lets the member use the action. */
  capabilities: readonly Capability[];
};

/** In menu order: the spec's four, then the rest of its six common tasks. */
export const QUICK_ACTIONS: readonly QuickAction[] = [
  {
    key: "initiative",
    label: "New initiative",
    letter: "I",
    hint: "Title, objectives, lead and target date",
    capabilities: ["create_initiative"],
  },
  {
    key: "communication",
    label: "Log communication",
    letter: "L",
    hint: "An email, call or message, in five fields",
    capabilities: ["log_records"],
  },
  {
    key: "contact",
    label: "Add contact",
    letter: "C",
    hint: "A person at a university office or organization",
    capabilities: ["log_records"],
  },
  {
    key: "decision",
    label: "Record decision",
    letter: "D",
    hint: "What was decided, when and by whom",
    capabilities: ["log_records"],
  },
  {
    key: "update",
    label: "Post update",
    letter: "U",
    hint: "Progress and status on an initiative you work on",
    capabilities: [
      "edit_owned_initiative",
      "edit_committee_initiative",
      "edit_any_initiative",
    ],
  },
  {
    key: "follow-up",
    label: "Add follow-up",
    letter: "F",
    hint: "A next action with a person responsible and a due date",
    capabilities: ["log_records"],
  },
  {
    key: "meeting",
    label: "Record meeting outcome",
    letter: "M",
    hint: "A communication with the channel set to Meeting",
    capabilities: ["log_records"],
  },
  {
    key: "document",
    label: "Upload or link document",
    letter: "A",
    hint: "Attach a file or a link to a record",
    capabilities: ["log_records"],
  },
  {
    key: "minutes",
    label: "Upload minutes",
    letter: "T",
    hint: "Find the action items in a committee's minutes",
    capabilities: ["log_records"],
  },
];

export const quickAction = (key: QuickActionKey): QuickAction =>
  QUICK_ACTIONS.find((a) => a.key === key)!;

/**
 * The actions this member may use. The database still enforces; this hides what it would refuse.
 * `minutes`: whether minutes processing is on.
 */
export function quickActionsFor(
  access: Access,
  { minutes }: { minutes: boolean },
): QuickActionKey[] {
  return QUICK_ACTIONS.filter((action) => minutes || action.key !== "minutes")
    .filter((action) =>
      action.capabilities.some((capability) => can(access, capability)),
    )
    .map((action) => action.key);
}

/** The action a letter opens, among those offered. */
export function quickActionForLetter(
  letter: string,
  offered: readonly QuickActionKey[],
): QuickActionKey | null {
  const wanted = letter.toUpperCase();
  return (
    QUICK_ACTIONS.find((a) => a.letter === wanted && offered.includes(a.key))
      ?.key ?? null
  );
}

const SEGMENT_TYPES: Record<string, RecordType> = {
  initiatives: "initiative",
  communications: "communication",
  contacts: "contact",
  departments: "department",
  decisions: "decision",
};

/**
 * The record a page shows, from its path: `/initiatives/INI-0042` (and its sub-pages) is
 * INI-0042. Lists, `/new` pages and pages outside records give null.
 */
export function recordFromPath(
  pathname: string,
): { type: RecordType; ref: string } | null {
  const [section, id] = pathname.split("/").filter(Boolean);
  const type = section ? SEGMENT_TYPES[section] : undefined;
  if (!type || !id) return null;
  const parsed = parseRecordRef(decodeURIComponent(id));
  return parsed && parsed.type === type ? parsed : null;
}
