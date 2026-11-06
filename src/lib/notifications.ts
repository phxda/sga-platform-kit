// Notification events as the app shows them (ARCHITECTURE.md section 9).

import type { Database } from "@/lib/database.types";

export type NotificationEvent =
  Database["public"]["Enums"]["notification_event"];

export const EVENT_LABELS: Record<NotificationEvent, string> = {
  initiative_assigned: "Added to an initiative",
  task_assigned: "Assigned a task",
  update_requested: "Someone asks for an update",
  initiative_status_changed:
    "Status changes on an initiative I lead or support",
  task_due_soon: "A follow-up is due soon",
  task_overdue: "A follow-up is overdue",
  initiative_update_overdue: "An initiative's update is overdue",
  escalated: "An item is escalated",
  finance_request_overdue: "A finance request is past its due date",
  finance_request_stalled: "A finance request is stalled",
};

/** Events whose email the member can turn off. Overdue reminders and escalations always email (D6). */
export const PREFERENCE_EVENTS = [
  "initiative_assigned",
  "task_assigned",
  "update_requested",
  "initiative_status_changed",
  "task_due_soon",
] as const satisfies readonly NotificationEvent[];

export type PreferenceEvent = (typeof PREFERENCE_EVENTS)[number];

export const ALWAYS_EMAIL_EVENTS = [
  "task_overdue",
  "initiative_update_overdue",
  "escalated",
] as const satisfies readonly NotificationEvent[];

/** No stored preference means email on. */
export function emailEnabled(
  preferences: Partial<Record<NotificationEvent, boolean>>,
  event: PreferenceEvent,
): boolean {
  return preferences[event] ?? true;
}
