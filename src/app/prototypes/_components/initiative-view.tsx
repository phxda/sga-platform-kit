import {
  ChatBubbleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DotsHorizontalIcon,
  EnvelopeClosedIcon,
  Pencil1Icon,
  PersonIcon,
  PlusIcon,
} from "@radix-ui/react-icons";
import type { ReactNode } from "react";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { CommitteeChip, PersonChip } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { cx } from "@/lib/cx";
import { people } from "./data";

/** A field that edits in place: the whole value is the click target. */
function Editable({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Edit ${label}`}
      className={cx(
        "group relative -mx-2 rounded-control px-2 py-1 hover:bg-surface-hover focus-visible:bg-surface-hover",
        className,
      )}
    >
      {children}
      <Pencil1Icon
        aria-hidden="true"
        className="absolute top-1.5 right-1.5 text-ink-subtle opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </div>
  );
}

function SectionTitle({
  id,
  children,
  aside,
}: {
  id: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        id={id}
        className="font-display text-lead font-semibold tracking-[-0.005em] text-ink"
      >
        {children}
      </h2>
      {aside}
    </div>
  );
}

const nextActions = [
  {
    id: "TSK-0261",
    title: "Get written confirmation of overnight staffing from Elena Vasquez",
    owner: people.maya,
    due: "Fri, Nov 6",
  },
  {
    id: "TSK-0258",
    title: "Draft the late-night study demand survey",
    owner: people.grace,
    due: "Wed, Oct 28",
    overdue: "2 days late",
  },
  {
    id: "TSK-0264",
    title: "Raise funding at the Nov 9 meeting with the Provost's office",
    owner: people.owen,
    due: "Mon, Nov 9",
  },
];

const timeline = [
  {
    kind: "communication" as const,
    id: "COM-0104",
    date: "Oct 14",
    channel: "Email",
    title: "Funding for overnight library staffing",
    who: "Maya Okafor to Dr. Ruth Abernathy, Undergraduate Education",
    state: "Awaiting response, 16 days",
    waiting: true,
  },
  {
    kind: "update" as const,
    date: "Oct 12",
    title: "Status changed from Planned to In Progress",
    who: "Maya Okafor",
    body: "Met Elena Vasquez. Brody can stay open 24 hours from Dec 5 to Dec 18 if two overnight security staff are funded, about $6,400 for the period.",
  },
  {
    kind: "communication" as const,
    id: "COM-0101",
    date: "Oct 9",
    channel: "Meeting",
    title: "Extended finals hours: what the library needs",
    who: "Maya Okafor and Grace Liu with Elena Vasquez, Sheridan Libraries",
    state: "Closed",
  },
  {
    kind: "communication" as const,
    id: "COM-0097",
    date: "Oct 2",
    channel: "Email",
    title: "Request for 24-hour Brody access during finals",
    who: "Maya Okafor to Elena Vasquez, Sheridan Libraries",
    state: "Responded Oct 6",
  },
];

const changelog = [
  ["Oct 26, 4:12 PM", "Maya Okafor", "changed Progress summary"],
  ["Oct 22, 9:40 AM", "Maya Okafor", "flagged a blocker for Leadership"],
  [
    "Oct 12, 6:05 PM",
    "Maya Okafor",
    "changed Status from Planned to In Progress",
  ],
  ["Oct 5, 11:18 AM", "Maya Okafor", "added Grace Liu as a supporter"],
  ["Oct 2, 3:31 PM", "Maya Okafor", "created the initiative"],
];

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-start gap-3 py-1.5 lg:grid-cols-1 lg:gap-0.5 xl:grid-cols-[8.5rem_1fr] xl:gap-3">
      <dt className="pt-1 text-table text-ink-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Properties() {
  return (
    <dl className="flex flex-col">
      <Property label="Status">
        <Editable label="status" className="inline-flex">
          <span className="inline-flex items-center gap-1">
            <StatusBadge kind="active" />
            <ChevronDownIcon aria-hidden="true" className="text-ink-subtle" />
          </span>
        </Editable>
      </Property>
      <Property label="Outcome">
        <Editable label="outcome">
          <span className="text-table text-ink-subtle">
            Not set. Required when completed or abandoned.
          </span>
        </Editable>
      </Property>
      <Property label="Category">
        <Editable label="category">
          <span className="text-table text-ink">Academic Affairs</span>
        </Editable>
      </Property>
      <Property label="Lead">
        <Editable label="lead">
          <PersonChip {...people.maya} />
        </Editable>
      </Property>
      <Property label="Supporting">
        <Editable label="supporting members">
          <span className="flex flex-col gap-1.5">
            <CommitteeChip name="Student Services" />
            <PersonChip {...people.grace} />
          </span>
        </Editable>
      </Property>
      <Property label="Originated by">
        <span className="block py-1 text-table text-ink">Maya Okafor</span>
      </Property>
      <Property label="Created">
        <span className="block py-1 text-table text-ink tabular-nums">
          Oct 2, 2026
        </span>
      </Property>
      <Property label="Start date">
        <Editable label="start date">
          <span className="text-table text-ink tabular-nums">Oct 12, 2026</span>
        </Editable>
      </Property>
      <Property label="Target date">
        <Editable label="target completion date">
          <span className="text-table text-ink tabular-nums">Dec 11, 2026</span>
          <span className="block text-caption text-ink-muted">in 6 weeks</span>
        </Editable>
      </Property>
      <Property label="Departments">
        <Editable label="related departments">
          <span className="flex flex-col text-table text-ink">
            <span>Sheridan Libraries</span>
            <span>Undergraduate Education</span>
          </span>
        </Editable>
      </Property>
      <Property label="Contacts">
        <Editable label="related contacts">
          <span className="flex flex-col text-table text-ink">
            <span>Elena Vasquez</span>
            <span>Dr. Ruth Abernathy</span>
          </span>
        </Editable>
      </Property>
      <Property label="Linked">
        <a href="#" className="group flex flex-col py-1">
          <RecordRef id="INI-0031" />
          <span className="text-table text-ink group-hover:underline">
            Quiet study space in the Mattin Center
          </span>
        </a>
      </Property>
    </dl>
  );
}

function NextActions() {
  return (
    <section aria-labelledby="next-actions">
      <SectionTitle
        id="next-actions"
        aside={
          <span className="text-table text-ink-muted tabular-nums">
            3 open, 2 done
          </span>
        }
      >
        Next actions
      </SectionTitle>
      <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
        {nextActions.map((action) => (
          <li
            key={action.id}
            className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface-hover sm:grid-cols-[auto_1fr_auto]"
          >
            <input
              type="checkbox"
              aria-label={`Mark done: ${action.title}`}
              className="mt-1 size-4 accent-brand"
            />
            <div className="min-w-0">
              <p className="text-body leading-snug text-ink">{action.title}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <PersonChip {...action.owner} />
                <RecordRef id={action.id} />
              </p>
            </div>
            <div className="col-start-2 text-table sm:col-start-3 sm:text-right">
              <span className="font-medium text-ink tabular-nums">
                {action.due}
              </span>
              {action.overdue && (
                <span className="flex items-center gap-1 font-semibold text-status-attention sm:justify-end">
                  <StatusGlyph kind="attention" size={13} />
                  {action.overdue}
                </span>
              )}
            </div>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2.5 text-table font-medium text-ink-link hover:bg-surface-hover"
          >
            <PlusIcon aria-hidden="true" />
            Add next action
          </button>
        </li>
      </ul>
    </section>
  );
}

function Blocker() {
  return (
    <section aria-labelledby="blockers">
      <SectionTitle id="blockers">Blockers and support needed</SectionTitle>
      <div className="rounded-panel border border-line border-l-[3px] border-l-status-attention bg-surface px-4 py-3">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table">
          <StatusBadge
            kind="attention"
            label="Needs Leadership attention"
            size="sm"
          />
          <span className="text-ink-muted">Open since Oct 22</span>
        </p>
        <p className="mt-2 text-body text-ink">
          Sheridan Libraries has not funded two overnight security staff for 5
          to Dec 18 (about $6,400). Without them Brody closes at 1 AM.
        </p>
        <p className="mt-1 text-table text-ink-muted">
          Support needed: Exec VP to raise it with the Provost&apos;s office.
        </p>
      </div>
    </section>
  );
}

function Timeline() {
  return (
    <section aria-labelledby="activity">
      <SectionTitle
        id="activity"
        aside={
          <div
            role="tablist"
            aria-label="Activity"
            className="flex gap-1 text-table"
          >
            {["All", "Updates", "Communications"].map((tab, i) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={i === 0}
                className={cx(
                  "h-7 rounded-control px-2",
                  i === 0
                    ? "bg-surface-selected font-semibold text-ink"
                    : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        }
      >
        Activity
      </SectionTitle>
      <ol className="relative flex flex-col gap-4 pl-7 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-line">
        {timeline.map((entry) => (
          <li key={entry.date + entry.title} className="relative">
            <span
              aria-hidden="true"
              className="absolute top-0.5 -left-7 inline-flex size-6 items-center justify-center rounded-full border border-line bg-surface text-ink-muted"
            >
              {entry.kind === "update" ? (
                <PersonIcon className="size-3" />
              ) : entry.channel === "Email" ? (
                <EnvelopeClosedIcon className="size-3" />
              ) : (
                <ChatBubbleIcon className="size-3" />
              )}
            </span>
            <div className="flex flex-wrap items-baseline gap-x-3 text-table text-ink-muted">
              <span className="font-semibold text-ink tabular-nums">
                {entry.date}
              </span>
              {entry.kind === "communication" ? (
                <>
                  <RecordRef id={entry.id} />
                  <span>{entry.channel}</span>
                </>
              ) : (
                <span>Progress update</span>
              )}
            </div>
            {entry.kind === "communication" ? (
              <div className="mt-0.5">
                <a
                  href="#"
                  className="text-body font-medium text-ink hover:underline"
                >
                  {entry.title}
                </a>
                <p className="text-table text-ink-muted">{entry.who}</p>
                <p
                  className={cx(
                    "text-table font-medium",
                    entry.waiting ? "text-status-attention" : "text-ink-muted",
                  )}
                >
                  {entry.state}
                </p>
              </div>
            ) : (
              <div className="mt-0.5">
                <p className="text-table font-medium text-ink">{entry.title}</p>
                <p className="mt-1 max-w-[68ch] text-body text-ink">
                  {entry.body}
                </p>
                <p className="text-table text-ink-muted">{entry.who}</p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Changelog() {
  return (
    <details className="group rounded-panel border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-table font-semibold text-ink hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden="true"
          className="text-ink-muted transition-transform duration-150 group-open:rotate-90"
        />
        Changelog
        <span className="font-normal text-ink-muted">14 changes</span>
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {changelog.map(([when, who, what]) => (
          <li
            key={when}
            className="flex flex-col gap-x-4 px-4 py-2 text-table sm:flex-row"
          >
            <span className="shrink-0 text-ink-muted tabular-nums sm:w-32">
              {when}
            </span>
            <span className="text-ink">
              {who} {what}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function NotesBlock({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-line pt-4">
      <h2 id={id} className="text-table font-semibold text-ink">
        {title}
      </h2>
      <div className="mt-1">{children}</div>
    </section>
  );
}

export function InitiativeView() {
  return (
    <article className="max-w-[90rem]">
      <nav aria-label="Breadcrumb" className="mb-3 text-table text-ink-muted">
        <a href="#" className="hover:text-ink hover:underline">
          Initiatives
        </a>
        <span aria-hidden="true" className="mx-2">
          /
        </span>
        <span aria-current="page">INI-0042</span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <RecordRef id="INI-0042" copyable />
            <StatusBadge kind="active" />
            <span className="text-table text-ink-muted">Academic Affairs</span>
          </div>
          <h1 className="mt-2 max-w-[34ch] font-display text-title font-extrabold tracking-[-0.015em] text-balance text-ink">
            Extend Brody Learning Commons hours during finals
          </h1>
          <p className="mt-2 text-table text-ink-muted">
            Led by Maya Okafor. Last update 4 days ago, target Dec 11.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 lg:shrink-0 lg:pt-7">
          <button type="button" className={buttonClass("primary")}>
            Post update
            <Kbd tone="brand">U</Kbd>
          </button>
          <button type="button" className={buttonClass("secondary")}>
            Log communication
          </button>
          <button
            type="button"
            aria-label="More actions"
            className={buttonClass("secondary", "md", true)}
          >
            <DotsHorizontalIcon aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="objective">
            <SectionTitle id="objective">Objective</SectionTitle>
            <Editable label="objective">
              <p className="max-w-[68ch] text-body text-ink">
                Keep Brody Learning Commons open 24 hours from the start of
                reading period through the last day of finals (Dec 5 to Dec 18),
                with J-Card entry after 11 PM. Success means Sheridan Libraries
                commits in writing by Nov 13 and posts the hours by Nov 20.
              </p>
            </Editable>
          </section>

          <section aria-labelledby="progress">
            <SectionTitle
              id="progress"
              aside={
                <span className="text-table text-ink-muted">
                  Updated Oct 26 by Maya Okafor
                </span>
              }
            >
              Current progress
            </SectionTitle>
            <Editable label="progress summary">
              <p className="max-w-[68ch] text-body text-ink">
                The library agrees in principle if overnight security is funded.
                Waiting on Undergraduate Education about funding; Grace&apos;s
                demand survey goes out once it is drafted.
              </p>
            </Editable>
          </section>

          <NextActions />
          <Blocker />
          <Timeline />
          <Changelog />
        </div>

        <aside aria-label="Initiative details" className="flex flex-col gap-5">
          <div className="rounded-panel border border-line bg-surface px-4 py-3">
            <Properties />
          </div>

          <NotesBlock id="notes" title="Notes">
            <Editable label="notes">
              <p className="text-table text-ink">
                Elena prefers email and replies within a week. The library tried
                24-hour Brody in spring 2023 and stopped over security costs.
              </p>
            </Editable>
          </NotesBlock>
          <NotesBlock id="lessons" title="Lessons learned">
            <p className="text-table text-ink-muted">
              Record what worked and what didn&apos;t once the initiative
              closes.
            </p>
          </NotesBlock>
          <NotesBlock id="handoff" title="Handoff notes">
            <p className="text-table text-ink-muted">
              What should the next person know? Handoff notes go into the
              transition package at the end of the term.
            </p>
            <button
              type="button"
              className={cx(buttonClass("secondary", "sm"), "mt-2")}
            >
              Write handoff notes
            </button>
          </NotesBlock>
        </aside>
      </div>
    </article>
  );
}
