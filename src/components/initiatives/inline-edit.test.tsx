import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { ToastProvider } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/action-result";
import { InlineEdit, type EditorApi } from "./inline-edit";

beforeAll(() => {
  // jsdom has neither; Radix Select calls them when it opens.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const options = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
];
const EDITORS: Record<string, (api: EditorApi<string>) => ReactNode> = {
  text: ({ value, set, error }) => (
    <TextField
      label="Field"
      value={value}
      onChange={(e) => set(e.target.value)}
      error={error()}
    />
  ),
  select: ({ value, set, error }) => (
    <Select
      label="Field"
      value={value}
      onValueChange={set}
      options={options}
      error={error()}
    />
  ),
  combobox: ({ value, set, error }) => (
    <Combobox
      label="Field"
      value={value}
      onValueChange={(v) => set(v ?? "")}
      options={options}
      error={error()}
    />
  ),
  date: ({ set, error }) => (
    <DatePicker
      label="Field"
      value="2026-11-06"
      onValueChange={(v) => set(v ?? "")}
      error={error()}
    />
  ),
};

function open(
  kind: string,
  save: (v: string) => Promise<ActionResult<unknown>> = vi.fn(),
) {
  render(
    <ToastProvider>
      <InlineEdit
        label="thing"
        canEdit
        initial="a"
        display="Alpha"
        editor={EDITORS[kind]!}
        save={save}
        savedMessage="Saved"
      />
    </ToastProvider>,
  );
  const trigger = screen.getByRole("button", { name: /Edit thing/ });
  fireEvent.click(trigger);
  return screen.getByRole("form", { name: "Edit thing" });
}
const escape = () =>
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
// First match: a combobox's list and clear button carry the label too.
const field = () => screen.getAllByLabelText("Field")[0];
const closed = () =>
  expect(screen.queryByRole("form", { name: "Edit thing" })).toBeNull();

describe.each(Object.keys(EDITORS))("the %s editor", (kind) => {
  it("takes focus on opening, and Escape closes it and returns to the value", () => {
    const form = open(kind);
    expect(document.activeElement).toBe(field());
    expect(form.contains(document.activeElement)).toBe(true);
    if (kind === "combobox") {
      // Focus opened its list: the first Escape closes only that.
      escape();
      expect(screen.queryByRole("form", { name: "Edit thing" })).toBeTruthy();
    }
    escape();
    closed();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /Edit thing/ }),
    );
  });

  it("focuses the field again when the save is refused", async () => {
    const form = open(kind, async () => ({
      ok: false,
      error: {
        code: "invalid",
        message: "No",
        fieldErrors: { value: ["No"] },
      },
    }));
    screen.getByRole("button", { name: "Save" }).focus();
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(document.activeElement).toBe(field());
  });
});

it("Escape closes an open select list or calendar first", async () => {
  open("select");
  fireEvent.keyDown(document.activeElement!, { key: "Enter" });
  expect(await screen.findByRole("listbox")).toBeTruthy();
  escape();
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByRole("form", { name: "Edit thing" })).toBeTruthy();
  cleanup();

  open("date");
  fireEvent.click(screen.getByRole("button", { name: "Open calendar" }));
  expect(await screen.findByRole("grid")).toBeTruthy();
  escape();
  expect(screen.queryByRole("grid")).toBeNull();
  expect(screen.getByRole("form", { name: "Edit thing" })).toBeTruthy();
});
