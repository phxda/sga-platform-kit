import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Breadcrumb } from "./breadcrumb";
import { EmptyState } from "./empty-state";

describe("Breadcrumb", () => {
  it("links the earlier steps and marks the last as the current page", () => {
    render(
      <Breadcrumb
        items={[
          { label: "Initiatives", href: "/initiatives" },
          { label: "INI-0042", href: "/initiatives/INI-0042" },
          { label: "Edit" },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(nav).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Initiatives" }).getAttribute("href"),
    ).toBe("/initiatives");
    expect(
      screen.getByRole("link", { name: "INI-0042" }).getAttribute("href"),
    ).toBe("/initiatives/INI-0042");
    // The page itself is text, not a link to itself.
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
    expect(screen.getByText("Edit").getAttribute("aria-current")).toBe("page");
  });
});

describe("EmptyState", () => {
  it("says what will appear and offers the action that fills it", () => {
    render(
      <EmptyState title="No documents yet" action={<button>Attach</button>}>
        Upload a file or paste a link.
      </EmptyState>,
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "No documents yet" }),
    ).toBeTruthy();
    expect(screen.getByText("Upload a file or paste a link.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Attach" })).toBeTruthy();
  });
});
