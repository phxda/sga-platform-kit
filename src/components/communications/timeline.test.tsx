import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CommunicationItem } from "@/server/queries/directory";
import { CommunicationTimeline } from "./timeline";

afterEach(cleanup);

const item = (n: number, occurredAt: string): CommunicationItem => ({
  id: `id-${n}`,
  ref: `COM-000${n}`,
  subject: `Subject ${n}`,
  occurredAt,
  channel: "Email",
  statusLabel: "Awaiting response",
  statusKind: "awaiting_response",
  responsible: "Avery Quinn",
  questionsRaised: null,
  summary: "Summary",
  followUp: null,
});

describe("CommunicationTimeline", () => {
  it("lists communications oldest first whatever order they arrive in", () => {
    render(
      <CommunicationTimeline
        today="2026-11-06"
        items={[
          item(2, "2026-10-20T15:00:00Z"),
          item(3, "2026-10-28T15:00:00Z"),
          item(1, "2026-10-01T15:00:00Z"),
        ]}
      />,
    );
    const entries = screen.getAllByTestId("timeline-entry");
    expect(entries.map((e) => e.textContent?.match(/COM-000\d/)?.[0])).toEqual([
      "COM-0001",
      "COM-0002",
      "COM-0003",
    ]);
  });
});
