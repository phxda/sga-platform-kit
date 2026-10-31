import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OutreachBrief } from "@/lib/schemas/outreach";
import { OutreachPanel } from "./outreach-panel";

vi.mock("@/server/actions/outreach", () => ({ loadOutreachBrief: vi.fn() }));

afterEach(cleanup);

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

const brief: OutreachBrief = {
  subject: {
    kind: "contact",
    id: id(1),
    ref: "CON-0004",
    name: "Dev Holm",
    title: "Coordinator",
    departmentName: "Dining Services",
  },
  communicationCount: 2,
  lastInteractionAt: "2026-09-17T13:00:00+00:00",
  members: [
    {
      memberId: id(2),
      name: "Marcus Bell",
      communicationCount: 2,
      lastAt: "2026-09-17T13:00:00+00:00",
      roles: ["Departmental liaison", "KSAS Senator"],
    },
  ],
  topics: [
    {
      ref: "COM-0078",
      subject: "Late-night shuttle schedule",
      occurredAt: "2026-09-17T13:00:00+00:00",
      count: 2,
    },
  ],
  initiatives: [
    {
      id: id(3),
      ref: "INI-0052",
      title: "Club fair redesign",
      statusLabel: "In Progress",
      statusKind: "active",
    },
  ],
  initiativeTotal: 3,
  latestResponse: {
    summary: "Dev will review the schedule.",
    receivedAt: "2026-09-20T13:00:00+00:00",
    responder: "Dev Holm",
    communicationRef: "COM-0078",
    subject: "Late-night shuttle schedule",
  },
  commitments: [
    {
      id: id(4),
      party: "external",
      description: "Send the cost estimate",
      dueDate: "2026-10-23",
      overdue: true,
      communicationRef: "COM-0078",
    },
  ],
  commitmentTotal: 1,
  owners: [
    {
      id: id(5),
      memberId: id(2),
      name: "Marcus Bell",
      roleLabel: "Departmental liaison",
      assignedAt: "2026-08-24T13:00:00+00:00",
      inherited: true,
    },
  ],
};

describe("OutreachPanel", () => {
  it("answers each question before reaching out", () => {
    render(<OutreachPanel brief={brief} historyHref="#history" />);
    const region = screen.getByRole("region", {
      name: "Before you reach out to Dev",
    });
    const talked = within(region).getByTestId("outreach-members");
    expect(talked.textContent).toContain("Marcus Bell");
    expect(talked.textContent).toContain("Departmental liaison · KSAS Senator");
    expect(within(region).getByTestId("outreach-topics").textContent).toContain(
      "Late-night shuttle schedule",
    );
    expect(
      within(region).getByTestId("outreach-initiatives").textContent,
    ).toContain("Club fair redesign");
    expect(
      within(region).getByTestId("outreach-initiatives").textContent,
    ).toContain("and 2 more");
    expect(
      within(region).getByTestId("outreach-response").textContent,
    ).toContain("Dev will review the schedule.");
    expect(within(region).getByTestId("outreach-owners").textContent).toContain(
      "through the department",
    );
    // Overdue is words and a glyph, with the date in American form.
    expect(
      within(region).getByTestId("outreach-commitments").textContent,
    ).toContain("Was due Oct 23");
    expect(
      within(region)
        .getByRole("link", { name: "All 2 communications" })
        .getAttribute("href"),
    ).toBe("#history");
  });

  it("does not link records inside the log form", () => {
    render(<OutreachPanel brief={brief} level={3} linked={false} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(
      screen.getByRole("heading", { level: 3, name: /Before you reach out/ }),
    ).toBeTruthy();
  });

  it("says plainly when nothing has happened yet", () => {
    render(
      <OutreachPanel
        brief={{
          ...brief,
          communicationCount: 0,
          lastInteractionAt: null,
          members: [],
          topics: [],
          initiatives: [],
          initiativeTotal: 0,
          latestResponse: null,
          commitments: [],
          commitmentTotal: 0,
          owners: [],
        }}
      />,
    );
    expect(
      screen.getByText("Nobody from SGA has logged a conversation yet."),
    ).toBeTruthy();
    expect(screen.getByText("No response recorded yet.")).toBeTruthy();
    expect(screen.getByText("Nothing outstanding.")).toBeTruthy();
  });
});
