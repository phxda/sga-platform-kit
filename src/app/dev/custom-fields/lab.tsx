"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { z } from "zod";
import {
  customFieldColumnChoices,
  customFieldColumns,
} from "@/components/custom-fields/custom-field-columns";
import { CustomFieldFilterControls } from "@/components/custom-fields/custom-field-filters";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { CustomFieldList } from "@/components/custom-fields/custom-field-value";
import { RecordForm } from "@/components/forms/record-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ColumnPicker, type ColumnChoice } from "@/components/ui/column-picker";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { TextField } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { Select } from "@/components/ui/select";
import { ToastProvider } from "@/components/ui/toast";
import { memberNames, type MemberChoice } from "@/lib/custom-fields/engine";
import {
  writeCustomFieldFilters,
  type CustomFieldFilters,
} from "@/lib/custom-fields/filters";
import {
  CUSTOM_FIELD_TYPE_LABELS,
  CUSTOM_FIELD_TYPES,
  SELECT_TYPES,
  type CustomFieldDef,
  type CustomFieldType,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";
import { customFieldsSchema, toFormValues } from "@/lib/schemas/custom-fields";
import {
  createCustomField,
  setCustomFieldValues,
} from "@/server/actions/custom-fields";

type Row = {
  id: string;
  ref: string;
  title: string;
  customFields: CustomFieldValues;
};

function AddField({ onAdded }: { onAdded: () => void }) {
  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState<CustomFieldType>("short_text");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isSelect = SELECT_TYPES.includes(fieldType);

  async function add() {
    setSaving(true);
    const result = await createCustomField({
      entity: "initiative",
      label,
      fieldType,
      required,
      options: isSelect
        ? options
            .split(",")
            .map((o) => o.trim())
            .filter(Boolean)
            .map((o) => ({ label: o }))
        : [],
    });
    setSaving(false);
    if (!result.ok) {
      setMessage(result.error.message);
      return;
    }
    setMessage(`Added "${label}" (key ${result.data.key}).`);
    setLabel("");
    setOptions("");
    onAdded();
  }

  return (
    <form
      className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <TextField
        label="Field name"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Select
        label="Type"
        value={fieldType}
        onValueChange={(v) => setFieldType(v as CustomFieldType)}
        options={CUSTOM_FIELD_TYPES.map((t) => ({
          value: t,
          label: CUSTOM_FIELD_TYPE_LABELS[t],
        }))}
      />
      <TextField
        label="Options"
        hint="Comma-separated, for select types"
        disabled={!isSelect}
        value={options}
        onChange={(e) => setOptions(e.target.value)}
      />
      <div className="flex flex-col gap-3 pb-1">
        <Checkbox
          label="Required"
          checked={required}
          onCheckedChange={setRequired}
        />
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Adding" : "Add field"}
        </Button>
      </div>
      {message && (
        <p role="status" className="text-table text-ink-muted sm:col-span-full">
          {message}
        </p>
      )}
    </form>
  );
}

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <Panel aria-labelledby={id}>
      <PanelHeading
        id={id}
        aside={<span className="text-caption text-ink-muted">{note}</span>}
      >
        {title}
      </PanelHeading>
      <div className="p-4 sm:p-5">{children}</div>
    </Panel>
  );
}

const BASE_COLUMNS: ColumnChoice[] = [
  { id: "ref", label: "ID", locked: true },
  { id: "title", label: "Title", locked: true },
];

export function FieldLab({
  defs,
  members,
  rows,
  filters,
  record,
}: {
  defs: CustomFieldDef[];
  members: MemberChoice[];
  rows: Row[];
  filters: CustomFieldFilters;
  record: Row | null;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const names = useMemo(() => memberNames(members), [members]);
  const choices = [...BASE_COLUMNS, ...customFieldColumnChoices(defs)];
  // New fields start visible, so a field added a moment ago shows as a column at once.
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = choices.map((c) => c.id).filter((id) => !hidden.includes(id));
  const columns: ColumnDef<Row, unknown>[] = [
    {
      id: "ref",
      header: "ID",
      accessorKey: "ref",
      cell: ({ row }: { row: { original: Row } }) => (
        <RecordRef id={row.original.ref} />
      ),
    },
    { id: "title", header: "Title", accessorKey: "title" },
    ...customFieldColumns<Row>(defs, (row) => row.customFields, names),
  ].filter((column) => visible.includes(column.id ?? ""));

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function applyFilters(next: CustomFieldFilters) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const params = writeCustomFieldFilters(
        new URLSearchParams(window.location.search),
        next,
      );
      const query = params.toString();
      startTransition(() =>
        router.replace(query ? `?${query}` : "?", { scroll: false }),
      );
    }, 250);
  }

  const formKey = defs.map((d) => `${d.id}:${d.required}`).join(",");
  const schema = z.object({
    customFields: customFieldsSchema(defs, {
      initial: record?.customFields ?? {},
    }),
  });

  return (
    <ToastProvider>
      <main className="mx-auto flex max-w-[90rem] flex-col gap-5 px-4 py-6 sm:px-6 xl:px-8">
        <header>
          <h1 className="font-display text-title font-extrabold tracking-[-0.015em] text-ink">
            Custom fields
          </h1>
          <p className="max-w-[68ch] text-body text-ink-muted">
            Initiative custom fields on every surface, read from the database on
            each request. Local development only.
          </p>
        </header>

        <Section
          id="lab-add"
          title="Add a field"
          note="Calls createCustomField"
        >
          <AddField onAdded={() => router.refresh()} />
        </Section>

        <div className="grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
          <Section
            id="lab-form"
            title="Initiative form"
            note={record ? record.ref : "No initiatives"}
          >
            {record && defs.length > 0 ? (
              <RecordForm
                key={formKey}
                formId="lab-initiative-custom-fields"
                recordId={record.id}
                schema={schema}
                defaultValues={{
                  customFields: toFormValues(defs, record.customFields),
                }}
                onSave={(values) =>
                  setCustomFieldValues({
                    entity: "initiative",
                    recordId: record.id,
                    values: values.customFields,
                  })
                }
                onSaved={() => router.refresh()}
                savedMessage="Custom fields saved"
                submitLabel="Save custom fields"
              >
                {(form) => (
                  <CustomFieldInputs
                    defs={defs}
                    form={form}
                    members={members}
                  />
                )}
              </RecordForm>
            ) : (
              <EmptyState title="No custom fields yet">
                Fields added above appear here as inputs.
              </EmptyState>
            )}
          </Section>

          <Section
            id="lab-page"
            title="Initiative page"
            note={record ? record.title : ""}
          >
            {record && defs.length > 0 ? (
              <CustomFieldList
                defs={defs}
                values={record.customFields}
                members={names}
              />
            ) : (
              <p className="text-table text-ink-muted">No custom fields yet.</p>
            )}
          </Section>
        </div>

        <Section id="lab-filters" title="Filters" note="cf.<key> URL params">
          {defs.length > 0 ? (
            <CustomFieldFilterControls
              defs={defs}
              value={filters}
              members={members}
              onChange={applyFilters}
            />
          ) : (
            <p className="text-table text-ink-muted">No custom fields yet.</p>
          )}
        </Section>

        <Panel aria-labelledby="lab-table">
          <PanelHeading
            id="lab-table"
            aside={
              <ColumnPicker
                choices={choices}
                visible={visible}
                onVisibleChange={(next) =>
                  setHidden(
                    choices.map((c) => c.id).filter((id) => !next.includes(id)),
                  )
                }
              />
            }
          >
            Initiatives table
          </PanelHeading>
          <div className="overflow-x-auto px-4 pb-2 sm:px-5">
            <DataTable
              caption="Initiatives with custom fields"
              columns={columns}
              data={rows}
              getRowId={(row) => row.id}
              empty={
                <p className="py-4 text-table text-ink-muted">
                  No initiatives match these filters.
                </p>
              }
            />
          </div>
        </Panel>
      </main>
    </ToastProvider>
  );
}
