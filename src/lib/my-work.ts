// Small, pure facts for My Work (task 6.3). Client-safe: no server imports.

export type AssignedRole = "lead" | "supporter" | "originator";

export const ROLE_LABELS: Record<AssignedRole, string> = {
  lead: "You lead",
  supporter: "You support",
  originator: "You started",
};

/**
 * The line under the page title: what is overdue or waiting, or plainly that nothing is.
 * The same numbers the sections below count.
 */
export function attentionSummary(counts: {
  overdueFollowUps: number;
  overdueUpdates: number;
  updateRequests: number;
  /** Finance requests past due or stalled; absent for members without finance access. */
  financeRequests?: number;
  /** Suggestions from the member's own minutes still waiting for a decision. */
  minutesSuggestions?: number;
}): string {
  const parts = [
    counts.overdueFollowUps > 0 &&
      `${counts.overdueFollowUps} overdue ${counts.overdueFollowUps === 1 ? "follow-up" : "follow-ups"}`,
    counts.overdueUpdates > 0 &&
      `${counts.overdueUpdates} overdue ${counts.overdueUpdates === 1 ? "update" : "updates"}`,
    counts.updateRequests > 0 &&
      `${counts.updateRequests} update ${counts.updateRequests === 1 ? "request" : "requests"}`,
    (counts.financeRequests ?? 0) > 0 &&
      `${counts.financeRequests} finance ${counts.financeRequests === 1 ? "request" : "requests"}`,
    (counts.minutesSuggestions ?? 0) > 0 &&
      `${counts.minutesSuggestions} minutes ${counts.minutesSuggestions === 1 ? "suggestion" : "suggestions"} to review`,
  ].filter((p): p is string => p !== false);
  return parts.length ? `Needs you: ${parts.join(", ")}.` : "Nothing overdue.";
}
