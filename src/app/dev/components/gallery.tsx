"use client";

import {
  DotsHorizontalIcon,
  Pencil1Icon,
  PlusIcon,
  TrashIcon,
} from "@radix-ui/react-icons";
import type { ColumnDef } from "@tanstack/react-table";
import { useState, type ReactNode } from "react";
import { Avatar, CommitteeChip, PersonChip } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { ColumnPicker } from "@/components/ui/column-picker";
import {
  Combobox,
  MemberOrCommitteePicker,
  type Assignee,
} from "@/components/ui/combobox";
import { DataTable } from "@/components/ui/data-table";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TextArea, TextField } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Panel } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { SegmentedControl, Tabs } from "@/components/ui/tabs";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { cx } from "@/lib/cx";
import { STATUS_KINDS } from "@/lib/status-kinds";

type Theme = "system" | "light" | "dark";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="font-display text-section font-semibold text-ink">
        {title}
      </h2>
      <Panel as="div" className="flex flex-wrap items-start gap-4 p-4">
        {children}
      </Panel>
    </section>
  );
}

function Sample({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <span className="text-caption text-ink-muted">{label}</span>
      {children}
    </div>
  );
}

const CONTACTS = [
  {
    value: "CON-0031",
    label: "Dr. Alicia Moreno",
    description: "Director of Dining, CON-0031",
  },
  {
    value: "CON-0044",
    label: "Marcus Bell",
    description: "Registrar, CON-0044",
  },
  {
    value: "CON-0052",
    label: "Priya Raman",
    description: "Library Operations, CON-0052",
  },
];

const ASSIGNEES: Assignee[] = [
  { kind: "member", id: "m1", name: "Owen Park", note: "President" },
  { kind: "member", id: "m2", name: "Grace Liu", note: "Senator" },
  { kind: "committee", id: "c1", name: "Academic Affairs" },
  { kind: "committee", id: "c2", name: "Health, Safety, and Sustainability" },
];

type Row = { id: string; title: string; group: string; owner: string };
const ROWS: Row[] = [
  {
    id: "INI-0042",
    title: "Extend library hours during finals",
    group: "In Progress",
    owner: "Grace Liu",
  },
  {
    id: "INI-0031",
    title: "Mental health day proposal",
    group: "In Progress",
    owner: "Owen Park",
  },
  {
    id: "INI-0017",
    title: "Course evaluation access",
    group: "Completed",
    owner: "Grace Liu",
  },
];
const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    accessorKey: "id",
    header: "ID",
    cell: (c) => <RecordRef id={c.getValue<string>()} />,
  },
  { accessorKey: "title", header: "Initiative" },
  { accessorKey: "owner", header: "Owner" },
];

function ToastDemo() {
  const toast = useToast();
  return (
    <>
      <Button
        onClick={() =>
          toast.show({
            title: "Status changed to In Progress",
            onUndo: () => {},
          })
        }
      >
        Show toast with Undo
      </Button>
      <Button
        onClick={() =>
          toast.show({
            title: "Link copied",
            description: "Paste it anywhere.",
          })
        }
      >
        Show plain toast
      </Button>
    </>
  );
}

export function Gallery() {
  const [theme, setTheme] = useState<Theme>("system");
  const [contact, setContact] = useState<string | null>("CON-0031");
  const [contactEmpty, setContactEmpty] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>("2026-11-06");
  const [channel, setChannel] = useState("email");
  const [status, setStatus] = useState("awaiting");
  const [campuses, setCampuses] = useState<string[]>(["homewood"]);
  const [columns, setColumns] = useState<string[]>(["ref", "title", "status"]);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);

  function chooseTheme(next: Theme) {
    setTheme(next);
    if (next === "system")
      document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
  }

  return (
    <ToastProvider>
      <main className="mx-auto flex max-w-[90rem] flex-col gap-8 px-4 py-6 sm:px-6 xl:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-title font-extrabold tracking-[-0.015em] text-ink">
              Components
            </h1>
            <p className="text-body text-ink-muted">
              Every component in every state. Local development only.
            </p>
          </div>
          <SegmentedControl
            label="Theme"
            value={theme}
            onValueChange={(v) => chooseTheme(v as Theme)}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </header>

        <Section id="buttons" title="Button and IconButton">
          {(["primary", "secondary", "ghost", "quiet", "danger"] as const).map(
            (variant) => (
              <Sample key={variant} label={variant}>
                <div className="flex flex-wrap gap-2">
                  <Button variant={variant} size="md">
                    Request update
                  </Button>
                  <Button variant={variant} size="sm">
                    Small
                  </Button>
                  <Button variant={variant} disabled>
                    Disabled
                  </Button>
                  {variant === "primary" && (
                    <Button
                      variant="primary"
                      kbd="N"
                      leadingIcon={<PlusIcon aria-hidden="true" />}
                    >
                      New
                    </Button>
                  )}
                </div>
              </Sample>
            ),
          )}
          <Sample label="IconButton with tooltip and shortcut">
            <div className="flex gap-2">
              <IconButton aria-label="Edit" shortcut="E">
                <Pencil1Icon aria-hidden="true" />
              </IconButton>
              <IconButton aria-label="More actions" variant="secondary">
                <DotsHorizontalIcon aria-hidden="true" />
              </IconButton>
              <IconButton aria-label="Remove" size="sm" variant="danger">
                <TrashIcon aria-hidden="true" />
              </IconButton>
            </div>
          </Sample>
          <Sample label="Tooltip">
            <Tooltip label="Post update" shortcut="U">
              <Button>Hover or focus me</Button>
            </Tooltip>
          </Sample>
          <Sample label="Kbd">
            <div className="flex gap-1">
              <Kbd>⌘K</Kbd>
              <Kbd>N</Kbd>
            </div>
          </Sample>
        </Section>

        <Section id="fields" title="TextField and TextArea">
          <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-2">
            <TextField
              label="Subject"
              required
              placeholder="What was this about?"
              hint="Shown in the activity timeline."
            />
            <TextField
              label="Contact email"
              defaultValue="not-an-email"
              error="Enter an email like name@jhu.edu."
            />
            <TextField label="Disabled field" defaultValue="Locked" disabled />
            <TextArea
              label="Summary"
              placeholder="What was said, and what happens next?"
            />
          </div>
        </Section>

        <Section id="selects" title="Select, Combobox and pickers">
          <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-2">
            <Select
              label="Status"
              required
              value={status}
              onValueChange={setStatus}
              options={[
                { value: "awaiting", label: "Awaiting response" },
                { value: "replied", label: "Replied" },
                { value: "closed", label: "Closed" },
              ]}
            />
            <Select
              label="Empty select"
              options={[{ value: "a", label: "Option A" }]}
              placeholder="Choose one"
            />
            <Combobox
              label="Contact"
              required
              options={CONTACTS}
              value={contact}
              onValueChange={setContact}
            />
            <Combobox
              label="Contact (empty)"
              options={CONTACTS}
              value={contactEmpty}
              onValueChange={setContactEmpty}
            />
            <MemberOrCommitteePicker
              assignees={ASSIGNEES}
              value={assignee}
              onValueChange={setAssignee}
            />
            <DatePicker
              label="Due date"
              value={date}
              onValueChange={setDate}
              hint="Type a date or open the calendar."
            />
          </div>
        </Section>

        <Section
          id="choices"
          title="Checkbox, CheckboxGroup, ColumnPicker, SegmentedControl and Tabs"
        >
          <Sample label="Checkbox">
            <div className="flex flex-col gap-2">
              <Checkbox label="Unchecked" />
              <Checkbox label="Checked" defaultChecked />
              <Checkbox label="Disabled" disabled />
              <Checkbox
                label="With hint"
                hint="Sends a reminder 3 days before."
              />
            </div>
          </Sample>
          <Sample label="CheckboxGroup">
            <div className="flex flex-col gap-4">
              <CheckboxGroup
                label="Campuses"
                options={[
                  { value: "homewood", label: "Homewood" },
                  { value: "peabody", label: "Peabody" },
                  { value: "east", label: "East Baltimore" },
                ]}
                value={campuses}
                onValueChange={setCampuses}
                hint="Choose every campus it affects."
              />
              <CheckboxGroup
                label="Funding"
                required
                options={[{ value: "fees", label: "Student fees" }]}
                value={[]}
                onValueChange={() => {}}
                error="Funding is required."
              />
            </div>
          </Sample>
          <Sample label="ColumnPicker">
            <ColumnPicker
              choices={[
                { id: "ref", label: "ID", locked: true },
                { id: "title", label: "Title", locked: true },
                { id: "status", label: "Status" },
                { id: "target", label: "Target date" },
                { id: "cf.budget", label: "Budget", group: "Custom fields" },
              ]}
              visible={columns}
              onVisibleChange={setColumns}
            />
          </Sample>
          <Sample label="SegmentedControl (channel)">
            <SegmentedControl
              label="Channel"
              value={channel}
              onValueChange={setChannel}
              options={[
                { value: "email", label: "Email" },
                { value: "meeting", label: "Meeting" },
                { value: "call", label: "Call" },
              ]}
            />
          </Sample>
          <div className="w-full max-w-xl">
            <Tabs
              label="Initiative sections"
              items={[
                {
                  value: "overview",
                  label: "Overview",
                  content: (
                    <p className="text-body text-ink">Overview content.</p>
                  ),
                },
                {
                  value: "activity",
                  label: "Activity",
                  content: (
                    <p className="text-body text-ink">Activity content.</p>
                  ),
                },
                {
                  value: "files",
                  label: "Files",
                  content: <p className="text-body text-ink">Files content.</p>,
                },
              ]}
            />
          </div>
        </Section>

        <Section id="overlays" title="Sheet, Dialog and Toast">
          <Button variant="primary" onClick={() => setSheet(true)}>
            Open sheet
          </Button>
          <Button onClick={() => setDialog(true)}>Open dialog</Button>
          <ToastDemo />
          <Sheet
            open={sheet}
            onOpenChange={setSheet}
            title="Log communication"
            draftState="Draft saved"
            footer={
              <>
                <Button onClick={() => setSheet(false)}>Cancel</Button>
                <Button variant="primary" onClick={() => setSheet(false)}>
                  Log communication
                </Button>
              </>
            }
          >
            <div className="flex flex-col gap-4">
              <TextField label="Subject" required />
              <TextArea label="Summary" />
            </div>
          </Sheet>
          <Dialog
            open={dialog}
            onOpenChange={setDialog}
            title="Abandon this initiative?"
            description="It stays in the record. Say why it stopped."
            footer={
              <>
                <Button onClick={() => setDialog(false)}>Keep it</Button>
                <Button variant="danger" onClick={() => setDialog(false)}>
                  Abandon initiative
                </Button>
              </>
            }
          >
            <TextArea label="Reason" required rows={3} />
          </Dialog>
        </Section>

        <Section
          id="badges"
          title="StatusBadge, OutcomeBadge, RecordRef, chips"
        >
          <Sample label="StatusBadge, tinted">
            <div className="flex flex-wrap gap-2">
              {STATUS_KINDS.map((kind) => (
                <StatusBadge key={kind} kind={kind} />
              ))}
            </div>
          </Sample>
          <Sample label="StatusBadge, bare, small">
            <div className="flex flex-wrap gap-3">
              {STATUS_KINDS.map((kind) => (
                <StatusBadge key={kind} kind={kind} bare size="sm" />
              ))}
            </div>
          </Sample>
          <Sample label="Custom label">
            <StatusBadge kind="active" label="Drafting proposal" />
          </Sample>
          <Sample label="OutcomeBadge">
            <div className="flex flex-col items-start gap-2">
              <OutcomeBadge outcome="Successful" />
              <OutcomeBadge outcome="Partially successful" size="sm" />
              <OutcomeBadge outcome={null} />
            </div>
          </Sample>
          <Sample label="RecordRef">
            <div className="flex flex-col gap-1">
              <RecordRef id="INI-0042" />
              <RecordRef id="INI-0042" copyable />
              <RecordRef id="COM-0101" href="/dev/components" copyable />
            </div>
          </Sample>
          <Sample label="PersonChip, CommitteeChip, Avatar">
            <div className="flex flex-col gap-2">
              <PersonChip name="Grace Liu" note="Senator" />
              <PersonChip name="Owen Park" />
              <CommitteeChip name="Academic Affairs" />
              <div className="flex gap-2">
                <Avatar name="Owen Park" size={28} />
                <Avatar initials="GL" size={22} />
              </div>
            </div>
          </Sample>
        </Section>

        <section aria-labelledby="table" className="flex flex-col gap-3">
          <h2
            id="table"
            className="font-display text-section font-semibold text-ink"
          >
            DataTable, EmptyState, Skeleton
          </h2>
          <Panel as="div" className="overflow-hidden">
            <DataTable
              caption="Initiatives sample"
              columns={COLUMNS}
              data={ROWS}
              groupBy={(r) => r.group}
              getRowId={(r) => r.id}
            />
          </Panel>
          <div className="grid gap-5 md:grid-cols-2">
            <Panel as="div">
              <EmptyState
                title="No follow-ups yet"
                action={
                  <Button
                    variant="primary"
                    leadingIcon={<PlusIcon aria-hidden="true" />}
                  >
                    Add follow-up
                  </Button>
                }
              >
                Follow-ups you create appear here, sorted by due date.
              </EmptyState>
            </Panel>
            <Panel as="div" className={cx("flex flex-col gap-3 p-4")}>
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="w-full" />
              <Skeleton className="w-5/6" />
            </Panel>
          </div>
        </section>
      </main>
    </ToastProvider>
  );
}
