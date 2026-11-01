"use client";

import type { ActionResult } from "@/lib/action-result";

export type NoticeState = { kind: "ok" | "error"; text: string } | null;

export function noticeFor(
  result: ActionResult<unknown>,
  okText: string,
): NoticeState {
  return result.ok
    ? { kind: "ok", text: okText }
    : { kind: "error", text: result.error.message };
}

/** One live region per screen: confirmations and errors from Settings actions. */
export function Notice({ notice }: { notice: NoticeState }) {
  return (
    <div aria-live="polite" className="min-h-6">
      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          data-testid="notice"
          className={`rounded-control border px-3 py-2 text-body ${
            notice.kind === "error"
              ? "border-danger text-ink-danger"
              : "border-line-strong text-ink"
          }`}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}
