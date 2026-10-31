import { describe, expect, it } from "vitest";
import { absoluteUrl, notificationEmail } from "./notification-email";

const base = {
  to: "ada@jhu.edu",
  recipientName: "Ada Lovelace",
  title: "You were added to INI-0042 as lead",
  body: "Fix <the> shuttle",
  url: "/initiatives/INI-0042",
  createdAt: "2026-11-06T17:30:00Z",
  appUrl: "https://sga.example.edu/",
  logoUrl: null,
};

describe("notificationEmail", () => {
  it("links to the record under APP_URL and uses an American date", () => {
    const email = notificationEmail(base);
    expect(email.subject).toBe(base.title);
    expect(email.text).toContain(
      "Open it: https://sga.example.edu/initiatives/INI-0042",
    );
    expect(email.html).toContain(
      'href="https://sga.example.edu/initiatives/INI-0042"',
    );
    expect(email.text).toContain("Sent Nov 6, 12:30 PM");
  });

  it("escapes the body in HTML", () => {
    expect(notificationEmail(base).html).toContain("Fix &lt;the&gt; shuttle");
  });

  it("joins paths without doubled slashes", () => {
    expect(absoluteUrl("http://localhost:3000/", "/my-work")).toBe(
      "http://localhost:3000/my-work",
    );
  });
});
