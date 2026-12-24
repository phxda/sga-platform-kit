"use client";

import { PlusIcon } from "@radix-ui/react-icons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RecordForm } from "@/components/forms/record-form";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { centsToInputValue } from "@/lib/money";
import { createFinanceRequestSchema } from "@/lib/schemas/finance";
import { createFinanceRequest } from "@/server/actions/finance";

/**
 * "New request": a side sheet over the Finance tab. Title, description and the requested
 * amount are required; the rest can wait. A new request starts in the default status and
 * the SGA contact is whoever creates it, unless another member is chosen.
 */
export function NewFinanceRequestButton({
  contacts,
  me,
}: {
  contacts: { id: string; name: string }[];
  me: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Each opening starts a new form.
  const [session, setSession] = useState(0);
  return (
    <>
      <Button
        variant="primary"
        leadingIcon={<PlusIcon aria-hidden="true" />}
        onClick={() => {
          setSession((n) => n + 1);
          setOpen(true);
        }}
      >
        New request
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="New finance request"
        description="Who is asking for what. You can fill in the rest later."
      >
        <RecordForm
          key={session}
          formId="finance-request"
          schema={createFinanceRequestSchema}
          defaultValues={{
            title: "",
            description: "",
            requestedAmount: "",
            dueDate: "",
            sgaContactMemberId: me ?? "",
            rsoName: "",
            rsoEmail: "",
            poInvoiceNumber: "",
          }}
          // The form's schema turns dollars into cents; the action does the same, so hand
          // it dollars again rather than converting twice.
          onSave={(values) =>
            createFinanceRequest({
              ...values,
              requestedAmount: centsToInputValue(values.requestedAmount),
            })
          }
          onSaved={(saved) => {
            setOpen(false);
            router.push(`/finance/${saved.ref}`);
          }}
          onCancel={() => setOpen(false)}
          stickyActions
          savedMessage={(saved) => `Created ${saved.ref}`}
          submitLabel="Create request"
        >
          {(form) => (
            <>
              <TextField
                label="Title"
                required
                maxLength={200}
                autoComplete="off"
                {...form.field("title")}
              />
              <TextArea
                label="Description"
                required
                rows={4}
                hint="What the money is for and who it is going to."
                {...form.field("description")}
              />
              <TextField
                label="Requested amount (dollars)"
                required
                inputMode="decimal"
                placeholder="1,250.00"
                autoComplete="off"
                {...form.field("requestedAmount")}
              />
              <DatePicker
                label="Due date"
                warnPast
                value={(form.values.dueDate as string) || null}
                onValueChange={(day) => form.setValue("dueDate", day ?? "")}
                error={form.error("dueDate")}
              />
              <Combobox
                label="SGA contact"
                options={contacts.map((c) => ({ value: c.id, label: c.name }))}
                value={(form.values.sgaContactMemberId as string) || null}
                onValueChange={(id) =>
                  form.setValue("sgaContactMemberId", id ?? "")
                }
                error={form.error("sgaContactMemberId")}
              />
              <TextField
                label="RSO contact name"
                maxLength={200}
                autoComplete="off"
                {...form.field("rsoName")}
              />
              <TextField
                label="RSO contact email"
                type="email"
                autoComplete="off"
                {...form.field("rsoEmail")}
              />
              <TextField
                label="PO or invoice number"
                maxLength={100}
                autoComplete="off"
                {...form.field("poInvoiceNumber")}
              />
            </>
          )}
        </RecordForm>
      </Sheet>
    </>
  );
}
