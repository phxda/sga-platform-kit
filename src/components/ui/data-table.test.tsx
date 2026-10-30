import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "./data-table";

afterEach(cleanup);

type Row = { id: string; name: string };
const columns: ColumnDef<Row, unknown>[] = [
  { id: "name", header: "Name", accessorFn: (r) => r.name },
];
const data: Row[] = ["Cara", "Abe", "Bea", "Dev"].map((name) => ({
  id: name,
  name,
}));
const names = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

describe("DataTable", () => {
  it("sorts on its own state by default", () => {
    render(<DataTable caption="People" columns={columns} data={data} />);
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    expect(names()).toEqual(["Abe", "Bea", "Cara", "Dev"]);
  });

  it("follows a sort order the caller keeps, and reports changes", () => {
    const onSortingChange = vi.fn();
    render(
      <DataTable
        caption="People"
        columns={columns}
        data={data}
        sorting={[{ id: "name", desc: true }]}
        onSortingChange={onSortingChange}
      />,
    );
    expect(names()).toEqual(["Dev", "Cara", "Bea", "Abe"]);
    // Descending is the current order; the next click turns sorting off.
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    expect(onSortingChange).toHaveBeenCalledWith([]);
    // The caller didn't change `sorting`, so the table did not reorder itself.
    expect(names()).toEqual(["Dev", "Cara", "Bea", "Abe"]);
  });

  it("shows one page of the sorted rows", () => {
    render(
      <DataTable
        caption="People"
        columns={columns}
        data={data}
        sorting={[{ id: "name", desc: false }]}
        pagination={{ pageIndex: 1, pageSize: 3 }}
      />,
    );
    expect(names()).toEqual(["Dev"]);
  });
});
