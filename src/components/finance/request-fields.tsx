"use client";

import { InlineEdit } from "@/components/initiatives/inline-edit";
import { Property } from "@/components/initiatives/initiative-fields";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { centsToInputValue, formatCents } from "@/lib/money";
import { editFinanceRequest } from "@/server/actions/finance";

// The request page's fields, each edited where it sits. `canEdit` is finance_access, which
// the page has already required; row security decides regardless.

const NOT_SET = <span className="text-table text-ink-subtle">Not set</span>;

type Field =
  | "title"
  | "description"
  | "requestedAmount"
  | "approvedAmount"
  | "poInvoiceNumber"
  | "dueDate"
  | "sgaContactMemberId"
  | "rsoName"
  | "rsoEmail"
  | "outcomeNote";

const save = (id: string, field: Field) => (value: string) =>
  editFinanceRequest({ id, [field]: value });

export function EditableTitle({
  id,
  title,
  canEdit,
}: {
  id: string;
  title: string;
  canEdit: boolean;
}) {
  return (
    <InlineEdit
      label="title"
      canEdit={canEdit}
      initial={title}
      className="mt-2"
      display={
        <h1 className="max-w-[40ch] font-display text-title font-semibold text-balance text-ink">
          {title}
        </h1>
      }
      editor={({ value, set, error }) => (
        <TextField
          label="Title"
          required
          autoFocus
          maxLength={200}
          value={value}
          onChange={(e) => set(e.target.value)}
          error={error("title")}
        />
      )}
      save={save(id, "title")}
      savedMessage="Title saved"
    />
  );
}

export function EditableProse({
  id,
  field,
  label,
  value,
  canEdit,
  empty,
  required = false,
}: {
  id: string;
  field: "description" | "outcomeNote";
  label: string;
  value: string | null;
  canEdit: boolean;
  empty: string;
  required?: boolean;
}) {
  return (
    <InlineEdit
      label={label.toLowerCase()}
      canEdit={canEdit}
      initial={value ?? ""}
      display={
        value ? (
          <p className="max-w-[68ch] whitespace-pre-line text-body text-ink">
            {value}
          </p>
        ) : (
          <p className="max-w-[68ch] text-table text-ink-muted">
            {empty}
            {canEdit && (
              <span className="mt-1 block font-semibold text-ink-link">
                Write {label.toLowerCase()}
              </span>
            )}
          </p>
        )
      }
      editor={({ value: v, set, error }) => (
        <TextArea
          label={label}
          required={required}
          rows={5}
          autoFocus
          value={v}
          onChange={(e) => set(e.target.value)}
          error={error(field)}
        />
      )}
      save={save(id, field)}
      savedMessage={`${label} saved`}
    />
  );
}

function TextProperty({
  id,
  field,
  label,
  value,
  canEdit,
  type = "text",
  maxLength,
}: {
  id: string;
  field: "poInvoiceNumber" | "rsoName" | "rsoEmail";
  label: string;
  value: string | null;
  canEdit: boolean;
  type?: "text" | "email";
  maxLength?: number;
}) {
  return (
    <Property label={label}>
      <InlineEdit
        label={label.toLowerCase()}
        canEdit={canEdit}
        initial={value ?? ""}
        display={
          value ? (
            <span className="text-body text-ink [overflow-wrap:anywhere]">
              {value}
            </span>
          ) : (
            NOT_SET
          )
        }
        editor={({ value: v, set, error }) => (
          <TextField
            label={label}
            type={type}
            autoFocus
            maxLength={maxLength}
            value={v}
            onChange={(e) => set(e.target.value)}
            error={error(field)}
          />
        )}
        save={save(id, field)}
        savedMessage={`${label} saved`}
      />
    </Property>
  );
}

function MoneyProperty({
  id,
  field,
  label,
  cents,
  canEdit,
}: {
  id: string;
  field: "requestedAmount" | "approvedAmount";
  label: string;
  cents: number | null;
  canEdit: boolean;
}) {
  return (
    <Property label={label}>
      <InlineEdit
        label={label.toLowerCase()}
        canEdit={canEdit}
        initial={cents === null ? "" : centsToInputValue(cents)}
        display={
          cents === null ? (
            NOT_SET
          ) : (
            <span className="text-body text-ink tabular-nums">
              {formatCents(cents)}
            </span>
          )
        }
        editor={({ value: v, set, error }) => (
          <TextField
            label={`${label} (dollars)`}
            inputMode="decimal"
            autoFocus
            value={v}
            onChange={(e) => set(e.target.value)}
            error={error(field)}
          />
        )}
        save={save(id, field)}
        savedMessage={`${label} saved`}
      />
    </Property>
  );
}

export function RequestProperties({
  id,
  canEdit,
  requestedAmountCents,
  approvedAmountCents,
  poInvoiceNumber,
  dueDate,
  overdue,
  sgaContactId,
  sgaContactName,
  rsoName,
  rsoEmail,
  contacts,
}: {
  id: string;
  canEdit: boolean;
  requestedAmountCents: number;
  approvedAmountCents: number | null;
  poInvoiceNumber: string | null;
  dueDate: string | null;
  overdue: boolean;
  sgaContactId: string | null;
  sgaContactName: string | null;
  rsoName: string | null;
  rsoEmail: string | null;
  contacts: { id: string; name: string }[];
}) {
  return (
    <dl>
      <MoneyProperty
        id={id}
        field="requestedAmount"
        label="Requested"
        cents={requestedAmountCents}
        canEdit={canEdit}
      />
      <MoneyProperty
        id={id}
        field="approvedAmount"
        label="Approved"
        cents={approvedAmountCents}
        canEdit={canEdit}
      />
      <TextProperty
        id={id}
        field="poInvoiceNumber"
        label="PO or invoice"
        value={poInvoiceNumber}
        canEdit={canEdit}
        maxLength={100}
      />
      <Property label="Due date">
        <InlineEdit
          label="due date"
          canEdit={canEdit}
          initial={dueDate ?? ""}
          display={
            dueDate ? (
              <span
                className={
                  overdue
                    ? "text-body font-semibold text-ink-danger tabular-nums"
                    : "text-body text-ink tabular-nums"
                }
              >
                {formatDate(dueDate)}
                {overdue && " (overdue)"}
              </span>
            ) : (
              NOT_SET
            )
          }
          editor={({ value, set, error }) => (
            <DatePicker
              label="Due date"
              warnPast
              value={value || null}
              onValueChange={(day) => set(day ?? "")}
              error={error("dueDate")}
            />
          )}
          save={save(id, "dueDate")}
          savedMessage="Due date saved"
        />
      </Property>
      <Property label="SGA contact">
        <InlineEdit
          label="SGA contact"
          canEdit={canEdit}
          initial={sgaContactId ?? ""}
          display={
            sgaContactName ? (
              <span className="text-body text-ink">{sgaContactName}</span>
            ) : (
              NOT_SET
            )
          }
          editor={({ value, set, error }) => (
            <Combobox
              label="SGA contact"
              options={contacts.map((c) => ({ value: c.id, label: c.name }))}
              value={value || null}
              onValueChange={(next) => set(next ?? "")}
              error={error("sgaContactMemberId")}
            />
          )}
          save={save(id, "sgaContactMemberId")}
          savedMessage="SGA contact saved"
        />
      </Property>
      <TextProperty
        id={id}
        field="rsoName"
        label="RSO contact"
        value={rsoName}
        canEdit={canEdit}
        maxLength={200}
      />
      <TextProperty
        id={id}
        field="rsoEmail"
        label="RSO email"
        value={rsoEmail}
        canEdit={canEdit}
        type="email"
      />
    </dl>
  );
}
