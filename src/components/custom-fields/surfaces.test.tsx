import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { RecordForm } from "@/components/forms/record-form";
import { ColumnPicker } from "@/components/ui/column-picker";
import { DataTable } from "@/components/ui/data-table";
import { ToastProvider } from "@/components/ui/toast";
import { ok, type ActionResult } from "@/lib/action-result";
import { describeCustomField, memberNames } from "@/lib/custom-fields/engine";
import type { CustomFieldFilters } from "@/lib/custom-fields/filters";
import { def } from "@/lib/custom-fields/test-fixtures";
import type {
  CustomFieldDef,
  CustomFieldValues,
} from "@/lib/custom-fields/types";
import { customFieldsSchema, toFormValues } from "@/lib/schemas/custom-fields";
import {
  customFieldColumnChoices,
  customFieldColumns,
} from "./custom-field-columns";
import { CustomFieldFilterControls } from "./custom-field-filters";
import { CustomFieldInputs } from "./custom-field-input";
import { CustomFieldList } from "./custom-field-value";

// Task 3.1 "Done when", at the component level: the four initiative surfaces (form,
// page, table column picker, filters) and the report builder's catalog are all driven by
// the definitions they are given, so a new definition reaches every one of them with no
// code change. e2e/custom-fields.spec.ts proves the same against the live database.

type Row = { id: string; title: string; customFields: CustomFieldValues };

const ROWS: Row[] = [
  { id: "a", title: "Shuttle", customFields: { season: "fall", budget: 100 } },
  { id: "b", title: "Allergens", customFields: { budget: 9 } },
  { id: "c", title: "Lighting", customFields: { season: "spring" } },
];

const members = [{ id: "m1", name: "Maya Chen", active: true }];

function Surfaces({
  defs,
  onSave = async () => ok({ id: "a" }),
}: {
  defs: CustomFieldDef[];
  onSave?: (values: {
    customFields: Record<string, unknown>;
  }) => Promise<ActionResult<{ id: string }>>;
}) {
  // Hosts track hidden columns, so a field added later starts visible.
  const [hidden, setHidden] = useState<string[]>([]);
  const [filters, setFilters] = useState<CustomFieldFilters>({});
  const choices = [
    { id: "title", label: "Title", locked: true },
    ...customFieldColumnChoices(defs),
  ];
  const visible = choices.map((c) => c.id).filter((id) => !hidden.includes(id));
  const columns = [
    { id: "title", header: "Title", accessorKey: "title" },
    ...customFieldColumns<Row>(
      defs,
      (row) => row.customFields,
      memberNames(members),
    ),
  ].filter((c) => c.id === "title" || visible.includes(c.id!));

  return (
    <ToastProvider>
      <section aria-label="Initiative form">
        <RecordForm
          key={defs.map((d) => d.id).join()}
          formId="surfaces"
          recordId="a"
          schema={z.object({ customFields: customFieldsSchema(defs) })}
          defaultValues={{
            customFields: toFormValues(defs, ROWS[0].customFields),
          }}
          onSave={onSave}
          savedMessage="Saved"
          draftDelay={10}
        >
          {(form) => (
            <CustomFieldInputs defs={defs} form={form} members={members} />
          )}
        </RecordForm>
      </section>
      <section aria-label="Initiative page">
        <CustomFieldList
          defs={defs}
          values={ROWS[0].customFields}
          members={memberNames(members)}
        />
      </section>
      <section aria-label="Initiatives table">
        <ColumnPicker
          choices={choices}
          visible={visible}
          onVisibleChange={(next) =>
            setHidden(
              choices.map((c) => c.id).filter((id) => !next.includes(id)),
            )
          }
        />
        <DataTable
          caption="Initiatives"
          columns={columns}
          data={ROWS}
          getRowId={(row) => row.id}
        />
      </section>
      <section aria-label="Filters">
        <CustomFieldFilterControls
          defs={defs}
          value={filters}
          onChange={setFilters}
          members={members}
        />
        <output data-testid="filters">{JSON.stringify(filters)}</output>
      </section>
    </ToastProvider>
  );
}

const season = def("single_select", {
  id: "d-season",
  key: "season",
  label: "Season",
  sortOrder: 0,
});
const budget = def("number", {
  id: "d-budget",
  key: "budget",
  label: "Budget",
  sortOrder: 1,
  helpText: "Total requested, in dollars",
});

const region = (name: string) => screen.getByRole("region", { name });

describe("custom field surfaces", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it("a definition added later appears in the form, page, column picker, table and filters", async () => {
    const view = render(<Surfaces defs={[season]} />);
    expect(
      within(region("Initiative form")).queryByLabelText("Budget"),
    ).toBeNull();
    expect(within(region("Initiative page")).queryByText("Budget")).toBeNull();
    expect(within(region("Filters")).queryByText("Budget")).toBeNull();

    // An admin adds "Budget" in Settings; the next render gets the new definitions.
    view.rerender(<Surfaces defs={[season, budget]} />);

    const form = within(region("Initiative form"));
    expect(form.getByLabelText("Budget")).toHaveProperty("value", "100");
    expect(form.getByText("Total requested, in dollars")).toBeTruthy();

    const page = within(region("Initiative page"));
    expect(page.getByText("Budget").tagName).toBe("DT");
    expect(page.getByText("100").closest("dd")).toBeTruthy();

    const table = within(region("Initiatives table"));
    expect(table.getByRole("columnheader", { name: "Budget" })).toBeTruthy();
    fireEvent.click(table.getByRole("button", { name: /^Columns/ }));
    const picker = await screen.findByRole("group", { name: "Custom fields" });
    expect(
      within(picker).getByRole("checkbox", { name: "Budget" }),
    ).toBeTruthy();

    const filters = within(region("Filters"));
    expect(filters.getByRole("group", { name: "Budget" })).toBeTruthy();
    expect(filters.getByLabelText("At least")).toBeTruthy();

    // The report builder (7.2) whitelists fields from the same descriptor.
    expect(describeCustomField(budget)).toMatchObject({
      id: "cf.budget",
      label: "Budget",
      valueKind: "number",
      filterKind: "range",
    });
  });

  it("archived definitions leave the form, columns and filters but keep their stored value on the page", () => {
    render(<Surfaces defs={[season, { ...budget, isArchived: true }]} />);
    expect(
      within(region("Initiative form")).queryByLabelText("Budget"),
    ).toBeNull();
    expect(
      within(region("Initiatives table")).queryByRole("columnheader", {
        name: "Budget",
      }),
    ).toBeNull();
    expect(within(region("Filters")).queryByText("Budget")).toBeNull();
    expect(within(region("Initiative page")).getByText("Budget")).toBeTruthy();
  });

  it("the column picker hides and shows a custom field column", async () => {
    render(<Surfaces defs={[season, budget]} />);
    const table = within(region("Initiatives table"));
    fireEvent.click(table.getByRole("button", { name: /^Columns/ }));
    const picker = await screen.findByRole("group", { name: "Custom fields" });
    fireEvent.click(within(picker).getByRole("checkbox", { name: "Budget" }));
    expect(table.queryByRole("columnheader", { name: "Budget" })).toBeNull();
    fireEvent.click(within(picker).getByRole("checkbox", { name: "Budget" }));
    expect(table.getByRole("columnheader", { name: "Budget" })).toBeTruthy();
  });

  it("custom field columns sort by value with empty values last", () => {
    render(<Surfaces defs={[season, budget]} />);
    const table = within(region("Initiatives table"));
    fireEvent.click(table.getByRole("button", { name: "Budget" }));
    const titles = () =>
      table
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent);
    expect(titles()).toEqual(["Allergens", "Shuttle", "Lighting"]);
    fireEvent.click(table.getByRole("button", { name: /Budget/ }));
    expect(titles()).toEqual(["Shuttle", "Allergens", "Lighting"]);
  });

  it("filter controls produce the shared filter object", () => {
    render(<Surfaces defs={[season, budget]} />);
    const filters = within(region("Filters"));
    fireEvent.click(filters.getByRole("checkbox", { name: "Fall" }));
    fireEvent.change(filters.getByLabelText("At least"), {
      target: { value: "10" },
    });
    expect(JSON.parse(screen.getByTestId("filters").textContent!)).toEqual({
      season: { op: "any", values: ["fall"] },
      budget: { op: "range", min: 10, max: null },
    });
  });

  it("the form validates a required field from its definition and saves stored values", async () => {
    const onSave = vi.fn(async () => ok({ id: "a" }));
    render(
      <Surfaces
        defs={[{ ...season, required: true }, budget]}
        onSave={onSave}
      />,
    );
    const form = within(region("Initiative form"));
    fireEvent.change(form.getByLabelText("Budget"), {
      target: { value: "not a number" },
    });
    fireEvent.click(form.getByRole("button", { name: /Save/ }));
    expect(await form.findAllByText("Budget must be a number.")).toHaveLength(
      2,
    );
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(form.getByLabelText("Budget"), {
      target: { value: "2,500" },
    });
    fireEvent.click(form.getByRole("button", { name: /Save/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      customFields: { season: "fall", budget: 2500 },
    });
  });
});
