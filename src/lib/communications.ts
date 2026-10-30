// Small, pure facts about communications (task 3.9). Client-safe.

import type { StatusKind } from "@/lib/status-kinds";

export type CommStatusKind =
  "awaiting_response" | "responded" | "follow_up" | "closed";

/** Communication statuses map onto the shared status glyphs; the label is always shown. */
export const COMM_KIND: Record<CommStatusKind, StatusKind> = {
  awaiting_response: "paused",
  responded: "active",
  follow_up: "attention",
  closed: "done",
};

export const COMMITMENT_PARTY_LABELS = {
  sga: "SGA committed",
  external: "They committed",
} as const;
export type CommitmentParty = keyof typeof COMMITMENT_PARTY_LABELS;

export type CommitmentStatus = "open" | "fulfilled" | "dropped";
