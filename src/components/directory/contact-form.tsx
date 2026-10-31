"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { RecordForm } from "@/components/forms/record-form";
import { TextArea, TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import type {
  CustomFieldDef,
  CustomFieldValues,
} from "@/lib/custom-fields/types";
import {
  toFormValues,
  type CustomFieldFormValue,
} from "@/lib/schemas/custom-fields";
import {
  asFormValues,
  contactSchema,
  departmentSchema,
  DEPARTMENT_KIND_LABELS,
  DEPARTMENT_KINDS,
} from "@/lib/schemas/directory";
import {
  createContact,
  createDepartment,
  updateContact,
  updateDepartment,
} from "@/server/actions/directory";

const NONE = "__none__";

type DepartmentChoice = { id: string; name: string };

type ContactValues = {
  fullName: string;
  title: string;
  departmentId: string;
  email: string;
  phone: string;
  officeLocation: string;
  otherContactInfo: string;
  subjectAreas: string;
  notes: string;
  customFields: Record<string, CustomFieldFormValue>;
};

export function ContactForm({
  defs,
  members,
  departments,
  record,
  defaultDepartmentId,
  onSaved,
  onCancel,
  stickyActions = false,
}: {
  defs: CustomFieldDef[];
  members: MemberChoice[];
  departments: DepartmentChoice[];
  /** A new contact's department, from the page the +New sheet opened over. */
  defaultDepartmentId?: string | null;
  /** Replaces opening the contact's page after a save (the +New sheet). */
  onSaved?: (saved: { id: string; ref: string }) => void;
  onCancel?: () => void;
  stickyActions?: boolean;
  record?: {
    id: string;
    ref: string;
    fullName: string;
    title: string | null;
    departmentId: string | null;
    email: string | null;
    phone: string | null;
    officeLocation: string | null;
    otherContactInfo: string | null;
    subjectAreas: string[];
    notes: string | null;
    customFields: CustomFieldValues;
  };
}) {
  const router = useRouter();
  const schema = useMemo(
    () =>
      asFormValues<ContactValues>(contactSchema(defs, record?.customFields)),
    [defs, record?.customFields],
  );
  const defaults: ContactValues = {
    fullName: record?.fullName ?? "",
    title: record?.title ?? "",
    departmentId: record?.departmentId ?? defaultDepartmentId ?? "",
    email: record?.email ?? "",
    phone: record?.phone ?? "",
    officeLocation: record?.officeLocation ?? "",
    otherContactInfo: record?.otherContactInfo ?? "",
    subjectAreas: record?.subjectAreas.join(", ") ?? "",
    notes: record?.notes ?? "",
    customFields: toFormValues(defs, record?.customFields),
  };
  return (
    <RecordForm
      formId="contact"
      recordId={record?.id}
      schema={schema}
      defaultValues={defaults}
      onSave={(values) =>
        record ? updateContact(record.id, values) : createContact(values)
      }
      onSaved={(saved) =>
        onSaved ? onSaved(saved) : router.push(`/contacts/${saved.ref}`)
      }
      onCancel={onCancel}
      stickyActions={stickyActions}
      savedMessage={record ? "Contact saved" : "Contact added"}
      submitLabel={record ? "Save contact" : "Add contact"}
    >
      {(form) => (
        <>
          <TextField
            label="Name"
            required
            autoFocus
            {...form.field("fullName")}
          />
          <TextField label="Title" {...form.field("title")} />
          <Select
            label="Department or organization"
            placeholder="None"
            value={form.values.departmentId || NONE}
            onValueChange={(v) =>
              form.setValue("departmentId", v === NONE ? "" : v)
            }
            options={[
              { value: NONE, label: "None" },
              ...departments.map((d) => ({ value: d.id, label: d.name })),
            ]}
            error={form.error("departmentId")}
          />
          <TextField label="Email" type="email" {...form.field("email")} />
          <TextField label="Phone" {...form.field("phone")} />
          <TextField
            label="Office location"
            {...form.field("officeLocation")}
          />
          <TextArea
            label="Other contact information"
            rows={2}
            {...form.field("otherContactInfo")}
          />
          <TextField
            label="Subject areas"
            hint="Separate with commas, such as housing, dining"
            {...form.field("subjectAreas")}
          />
          <TextArea label="Notes" {...form.field("notes")} />
          <CustomFieldInputs defs={defs} form={form} members={members} />
        </>
      )}
    </RecordForm>
  );
}

type DepartmentValues = {
  name: string;
  kind: string;
  parentId: string;
  description: string;
  website: string;
  email: string;
  phone: string;
  location: string;
  subjectAreas: string;
  notes: string;
  customFields: Record<string, CustomFieldFormValue>;
};

export function DepartmentForm({
  defs,
  members,
  departments,
  record,
}: {
  defs: CustomFieldDef[];
  members: MemberChoice[];
  departments: DepartmentChoice[];
  record?: {
    id: string;
    ref: string;
    name: string;
    kind: string;
    parentId: string | null;
    description: string | null;
    website: string | null;
    email: string | null;
    phone: string | null;
    location: string | null;
    subjectAreas: string[];
    notes: string | null;
    customFields: CustomFieldValues;
  };
}) {
  const router = useRouter();
  const schema = useMemo(
    () =>
      asFormValues<DepartmentValues>(
        departmentSchema(defs, record?.customFields),
      ),
    [defs, record?.customFields],
  );
  const defaults: DepartmentValues = {
    name: record?.name ?? "",
    kind: record?.kind ?? "department",
    parentId: record?.parentId ?? "",
    description: record?.description ?? "",
    website: record?.website ?? "",
    email: record?.email ?? "",
    phone: record?.phone ?? "",
    location: record?.location ?? "",
    subjectAreas: record?.subjectAreas.join(", ") ?? "",
    notes: record?.notes ?? "",
    customFields: toFormValues(defs, record?.customFields),
  };
  return (
    <RecordForm
      formId="department"
      recordId={record?.id}
      schema={schema}
      defaultValues={defaults}
      onSave={(values) =>
        record ? updateDepartment(record.id, values) : createDepartment(values)
      }
      onSaved={(saved) => router.push(`/departments/${saved.ref}`)}
      savedMessage={record ? "Department saved" : "Department added"}
      submitLabel={record ? "Save department" : "Add department"}
    >
      {(form) => (
        <>
          <TextField label="Name" required autoFocus {...form.field("name")} />
          <Select
            label="Type"
            value={form.values.kind}
            onValueChange={(v) => form.setValue("kind", v)}
            options={DEPARTMENT_KINDS.map((k) => ({
              value: k,
              label: DEPARTMENT_KIND_LABELS[k],
            }))}
            error={form.error("kind")}
          />
          <Select
            label="Part of"
            placeholder="None"
            value={form.values.parentId || NONE}
            onValueChange={(v) =>
              form.setValue("parentId", v === NONE ? "" : v)
            }
            options={[
              { value: NONE, label: "None" },
              ...departments
                .filter((d) => d.id !== record?.id)
                .map((d) => ({ value: d.id, label: d.name })),
            ]}
            error={form.error("parentId")}
          />
          <TextArea
            label="Description"
            rows={3}
            {...form.field("description")}
          />
          <TextField label="Website" type="url" {...form.field("website")} />
          <TextField label="Email" type="email" {...form.field("email")} />
          <TextField label="Phone" {...form.field("phone")} />
          <TextField label="Location" {...form.field("location")} />
          <TextField
            label="Subject areas"
            hint="Separate with commas, such as housing, dining"
            {...form.field("subjectAreas")}
          />
          <TextArea label="Notes" {...form.field("notes")} />
          <CustomFieldInputs defs={defs} form={form} members={members} />
        </>
      )}
    </RecordForm>
  );
}
