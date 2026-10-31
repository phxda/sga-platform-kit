import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = {
  id: string;
  status: "pending" | "sent" | "failed";
  claimed: boolean;
  sentAt: boolean;
};

// A stand-in for the notifications table with the same claim rules as claim_pending_emails:
// a row that carries the sent marker is finished, never handed out again. (The SQL itself is
// covered by supabase/tests/50-review-fixes-phase6.test.sql.)
const rows: Row[] = [];
let failRecord = false;
let failMark = false;
const sendEmail = vi.fn(async (_message: unknown) => {});

const rpc = vi.fn(async (name: string, args: Record<string, unknown> = {}) => {
  if (name === "claim_pending_emails") {
    for (const r of rows)
      if (r.status === "pending" && r.sentAt) r.status = "sent";
    const picked = rows.filter(
      (r) => r.status === "pending" && !r.sentAt && !r.claimed,
    );
    // The real claim expires after ten minutes; this test asks for the worst case.
    rows.forEach((r) => (r.claimed = false));
    return {
      data: picked.map((r) => ({
        id: r.id,
        recipient_email: "a@b.test",
        recipient_name: "A",
        event: "escalated",
        title: "t",
        body: null,
        url: "/",
        created_at: "2026-10-31T00:00:00Z",
      })),
      error: null,
    };
  }
  if (name === "public_branding") return { data: null, error: null };
  const row = rows.find((r) => r.id === args.p_id)!;
  if (name === "mark_email_sent") {
    if (failMark) return { data: null, error: { message: "mark down" } };
    row.sentAt = true;
    return { data: null, error: null };
  }
  if (name === "record_email_result") {
    if (failRecord) return { data: null, error: { message: "db down" } };
    row.status = args.p_sent ? "sent" : "failed";
    return { data: null, error: null };
  }
  throw new Error(`unexpected rpc ${name}`);
});

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/server/email/send", () => ({
  sendEmail: (m: unknown) => sendEmail(m),
}));
vi.mock("@/server/email/notification-email", () => ({
  notificationEmail: (x: unknown) => x,
}));

import { deliverPendingEmails } from "./email";

beforeEach(() => {
  rows.length = 0;
  rows.push({ id: "n1", status: "pending", claimed: false, sentAt: false });
  failRecord = false;
  failMark = false;
  sendEmail.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const fast = { retryDelayMs: 0 };

describe("deliverPendingEmails", () => {
  it("sends and records once", async () => {
    expect(await deliverPendingEmails(25, fast)).toEqual({
      claimed: 1,
      sent: 1,
      failed: 0,
      recordFailed: 0,
    });
    expect(rows[0].status).toBe("sent");
    expect(await deliverPendingEmails(25, fast)).toMatchObject({ claimed: 0 });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("does not send again when the final result cannot be recorded", async () => {
    failRecord = true;
    const first = await deliverPendingEmails(25, fast);
    expect(first).toEqual({ claimed: 1, sent: 1, failed: 0, recordFailed: 0 });
    expect(rows[0].sentAt).toBe(true);
    failRecord = false;
    const second = await deliverPendingEmails(25, fast);
    expect(second.claimed).toBe(0);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(rows[0].status).toBe("sent");
  });

  it("retries a failing write before giving up", async () => {
    let calls = 0;
    const original = rpc.getMockImplementation()!;
    rpc.mockImplementation(
      async (name: string, args?: Record<string, unknown>) => {
        if (name === "record_email_result" && (calls += 1) < 3) {
          return { data: null, error: { message: "blip" } };
        }
        return original(name, args);
      },
    );
    expect(await deliverPendingEmails(25, fast)).toMatchObject({
      sent: 1,
      recordFailed: 0,
    });
    expect(rows[0].status).toBe("sent");
    rpc.mockImplementation(original);
  });

  it("reports recordFailed when nothing about a send could be stored", async () => {
    failRecord = true;
    failMark = true;
    const run = await deliverPendingEmails(25, fast);
    expect(run).toEqual({ claimed: 1, sent: 0, failed: 0, recordFailed: 1 });
    expect(console.error).toHaveBeenCalled();
  });

  it("records a failed send without counting it as sent", async () => {
    sendEmail.mockRejectedValueOnce(new Error("provider said no"));
    expect(await deliverPendingEmails(25, fast)).toEqual({
      claimed: 1,
      sent: 0,
      failed: 1,
      recordFailed: 0,
    });
    expect(rows[0].status).toBe("failed");
  });
});
