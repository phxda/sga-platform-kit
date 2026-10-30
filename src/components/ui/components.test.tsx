import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button, IconButton } from "./button";
import { RecordRef } from "./record-ref";
import { OutcomeBadge, StatusBadge } from "./status-badge";
import { STATUS_KINDS } from "@/lib/status-kinds";
import { Combobox } from "./combobox";
import { Checkbox } from "./checkbox";
import { TextField } from "./field";

describe("components", () => {
  it("IconButton exposes its aria-label as the accessible name", () => {
    render(
      <IconButton aria-label="Edit">
        <span />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("Button shows its shortcut hint", () => {
    render(<Button kbd="N">New</Button>);
    expect(screen.getByText("N").tagName).toBe("KBD");
  });

  it("StatusBadge always pairs a glyph with a label for every kind", () => {
    for (const kind of STATUS_KINDS) {
      const { container, unmount } = render(<StatusBadge kind={kind} />);
      expect(container.querySelector(`svg[data-glyph="${kind}"]`)).toBeTruthy();
      expect(container.textContent?.length).toBeGreaterThan(3);
      unmount();
    }
  });

  it("OutcomeBadge explains an unset outcome", () => {
    render(<OutcomeBadge outcome={null} />);
    expect(screen.getByText(/Not set\. Required when completed/)).toBeTruthy();
  });

  it("RecordRef copies the ID", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<RecordRef id="INI-0042" copyable />);
    fireEvent.click(screen.getByRole("button", { name: "Copy INI-0042" }));
    expect(writeText).toHaveBeenCalledWith("INI-0042");
  });

  it("TextField ties label, hint and error to the input", () => {
    render(
      <TextField
        label="Subject"
        required
        hint="Shown in the timeline."
        error="Required."
      />,
    );
    const input = screen.getByRole("textbox", { name: /Subject/ });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain("-hint");
    expect(input.getAttribute("aria-describedby")).toContain("-error");
  });

  it("Checkbox is labelled and toggles", () => {
    const onChange = vi.fn();
    render(<Checkbox label="Remind me" onCheckedChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Remind me" }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("Combobox filters and chooses with the keyboard", () => {
    const onChange = vi.fn();
    render(
      <Combobox
        label="Contact"
        value={null}
        onValueChange={onChange}
        options={[
          { value: "a", label: "Alicia Moreno" },
          { value: "b", label: "Marcus Bell" },
        ]}
      />,
    );
    const box = screen.getByRole("combobox", { name: "Contact" });
    fireEvent.change(box, { target: { value: "mar" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("b");
  });
});
