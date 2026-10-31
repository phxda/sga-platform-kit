"use client";

import { useRouter } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { todayIso } from "@/lib/dates";
import { asFormValues } from "@/lib/schemas/directory";
import { decisionSchema } from "@/lib/schemas/documents";
import { createDecision, updateDecision } from "@/server/actions/decisions";

type Values = {
  title: string;
  decidedOn: string;
  decidedBy: string;
  description: string;
};

const schema = asFormValues<Values>(decisionSchema);

export function DecisionForm({
  record,
  onSaved,
  onCancel,
  stickyActions = false,
}: {
  /** Replaces opening the decision's page after a save (the +New sheet). */
  onSaved?: (saved: { id: string; ref: string }) => void;
  onCancel?: () => void;
  stickyActions?: boolean;
  record?: {
    id: string;
    ref: string;
    title: string;
    decidedOn: string;
    decidedBy: string;
    description: string | null;
  };
}) {
  const router = useRouter();
  const defaults: Values = {
    title: record?.title ?? "",
    decidedOn: record?.decidedOn ?? todayIso(),
    decidedBy: record?.decidedBy ?? "",
    description: record?.description ?? "",
  };
  return (
    <RecordForm
      formId="decision"
      recordId={record?.id}
      schema={schema}
      defaultValues={defaults}
      onSave={(values) =>
        record ? updateDecision(record.id, values) : createDecision(values)
      }
      onSaved={(saved) =>
        onSaved ? onSaved(saved) : router.push(`/decisions/${saved.ref}`)
      }
      onCancel={onCancel}
      stickyActions={stickyActions}
      savedMessage={record ? "Decision saved" : "Decision recorded"}
      submitLabel={record ? "Save decision" : "Record decision"}
    >
      {(form) => (
        <>
          <TextField
            label="Decision"
            required
            autoFocus
            hint="What was decided, in a sentence"
            {...form.field("title")}
          />
          <DatePicker
            label="Date decided"
            required
            value={form.values.decidedOn || null}
            onValueChange={(v) => form.setValue("decidedOn", v ?? "")}
            error={form.error("decidedOn")}
          />
          <TextField
            label="Decided by"
            required
            hint="A person or body, such as Senate vote, 18-3"
            {...form.field("decidedBy")}
          />
          <TextArea
            label="Description"
            rows={6}
            hint="Context, reasoning and what happens next. Link the initiatives, communications and documents it relates to on the decision's page."
            {...form.field("description")}
          />
        </>
      )}
    </RecordForm>
  );
}
