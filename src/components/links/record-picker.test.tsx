import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/server/actions/links", () => ({
  searchRecords: async () => ({
    ok: true,
    data: [
      { type: "contact", id: "self", ref: "CON-0001", title: "This contact" },
      { type: "contact", id: "old", ref: "CON-0002", title: "Linked already" },
      { type: "contact", id: "new", ref: "CON-0003", title: "Someone else" },
    ],
  }),
}));
import { MemberOrCommitteePicker } from "@/components/ui/combobox";
import { RecordPicker } from "./record-picker";

afterEach(cleanup);

it("leaves out the record itself and marks only real links as linked", async () => {
  render(
    <RecordPicker
      self="contact:self"
      excluded={new Set(["contact:old"])}
      onPick={() => {}}
    />,
  );
  expect(await screen.findByText("Someone else")).toBeTruthy();
  expect(screen.queryByText("This contact")).toBeNull();
  expect(
    screen.getByRole("button", { name: "Already linked Linked already" }),
  ).toBeTruthy();
});

it("the shared picker mentions committees only when it offers some", () => {
  const member = { kind: "member" as const, id: "m", name: "Ada" };
  const props = { value: null, onValueChange: () => {} };
  render(<MemberOrCommitteePicker {...props} assignees={[member]} />);
  expect(screen.getByPlaceholderText("Search members")).toBeTruthy();
  cleanup();
  render(
    <MemberOrCommitteePicker
      {...props}
      assignees={[member, { kind: "committee", id: "c", name: "Finance" }]}
    />,
  );
  expect(
    screen.getByPlaceholderText("Search members and committees"),
  ).toBeTruthy();
});
