import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DatePicker } from "./date-picker";

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z") }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Field({
  initial,
  warnPast,
}: {
  initial: string | null;
  warnPast?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DatePicker
        label="Day"
        value={value}
        onValueChange={setValue}
        warnPast={warnPast}
      />
      <output>{value}</output>
    </>
  );
}
const input = () => screen.getByLabelText<HTMLInputElement>("Day");
function type(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.blur(input());
}

it("shows the year and keeps it when a date is typed without one", () => {
  render(<Field initial="2020-01-01" />);
  expect(input().value).toBe("Wed, Jan 1, 2020");
  type("Jan 2");
  expect(screen.getByText("2020-01-02")).toBeTruthy();
  type("Jan 2, 2027");
  expect(screen.getByText("2027-01-02")).toBeTruthy();
});

it("uses this year, and today as the example, when the field is empty", () => {
  render(<Field initial={null} />);
  expect(input().placeholder).toBe("Thu, Dec 24, 2026");
  type("nonsense");
  expect(
    screen.getByText("Enter a date like Dec 24 or 12/24/2026."),
  ).toBeTruthy();
  type("Dec 30");
  expect(screen.getByText("2026-12-30")).toBeTruthy();
});

it("warns about a past date only where asked, and still accepts it", () => {
  render(<Field initial={null} warnPast />);
  type("Dec 24");
  expect(screen.queryByText("This date is in the past.")).toBeNull();
  type("Dec 23");
  expect(screen.getByText("This date is in the past.")).toBeTruthy();
  expect(screen.getByText("2026-12-23")).toBeTruthy();
  cleanup();
  render(<Field initial="2020-01-01" />);
  expect(screen.queryByText("This date is in the past.")).toBeNull();
});
