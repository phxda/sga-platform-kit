import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  ChevronDownIcon,
  DashIcon,
  MixerHorizontalIcon,
  PlusIcon,
} from "@radix-ui/react-icons";
import type { Metadata } from "next";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { STATUS_KIND_CLASSES } from "@/lib/status-kinds";
import { buttonClass } from "@/components/ui/button";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { cx } from "@/lib/cx";
import {
  needsAttention,
  outcomeDistribution,
  people,
  recentlyCompleted,
  statusDistribution,
  summaryCards,
  term,
  upcomingDeadlines,
  type SummaryCard,
} from "../_components/data";
import { PrototypeShell } from "../_components/shell";

export const metadata: Metadata = { title: "Dashboard prototype" };

const FILTERS = [
  "Committee",
  "Member",
  "Status",
  "Outcome",
  "Department",
  "Stakeholder",
];

function FilterBar() {
  return (
    <div
      role="toolbar"
      aria-label="Dashboard filters"
      className="flex flex-wrap items-center gap-2"
    >
      <button type="button" className={buttonClass("secondary", "sm")}>
        <CalendarIcon aria-hidden="true" className="text-ink-muted" />
        <span>
          {term.name}
          <span className="hidden font-normal text-ink-muted sm:inline">
            , {term.range}
          </span>
        </span>
        <ChevronDownIcon aria-hidden="true" className="text-ink-muted" />
      </button>
      <span
        aria-hidden="true"
        className="mx-1 hidden h-5 w-px bg-line sm:block"
      />
      {FILTERS.map((filter) => (
        <button
          key={filter}
          type="button"
          className="hidden h-8 items-center gap-1 rounded-control border border-dashed border-line-strong px-2.5 text-table text-ink-muted hover:border-solid hover:bg-surface hover:text-ink sm:inline-flex"
        >
          <PlusIcon aria-hidden="true" className="size-3.5" />
          {filter}
        </button>
      ))}
      <button
        type="button"
        className={cx(buttonClass("secondary", "sm"), "sm:hidden")}
      >
        <MixerHorizontalIcon aria-hidden="true" className="text-ink-muted" />
        Filters
      </button>
    </div>
  );
}

function Change({ card }: { card: SummaryCard }) {
  const Icon =
    card.change > 0 ? ArrowUpIcon : card.change < 0 ? ArrowDownIcon : DashIcon;
  const amount =
    card.change === 0
      ? "No change"
      : `${Math.abs(card.change)} ${card.change > 0 ? "more" : "fewer"}`;
  return (
    <span className="flex items-center gap-1 text-caption text-ink-muted">
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span>
        {amount}
        {card.change !== 0 && (
          <span className="hidden 2xl:inline"> {card.changeNote}</span>
        )}
      </span>
    </span>
  );
}

function SummaryStrip() {
  return (
    <Panel
      as="div"
      className="grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4 xl:grid-cols-7"
    >
      {summaryCards.map((card, index) => (
        <a
          key={card.key}
          href="#"
          className={cx(
            "group flex min-h-28 flex-col gap-1 bg-surface px-4 py-3.5 hover:bg-surface-hover",
            // The last card fills the row on phones and tablets.
            index === summaryCards.length - 1 && "col-span-2 xl:col-span-1",
          )}
        >
          <span className="flex items-start gap-1.5 text-table font-medium text-ink-muted group-hover:text-ink xl:min-h-10">
            {card.glyph && (
              <span
                className={cx("mt-[3px]", STATUS_KIND_CLASSES[card.glyph].fg)}
              >
                <StatusGlyph kind={card.glyph} size={14} />
              </span>
            )}
            {card.label}
          </span>
          <span className="font-display text-figure font-semibold tracking-[-0.02em] text-ink tabular-nums">
            {card.value}
          </span>
          {card.secondary && (
            <span className="-mt-1 text-table text-ink-muted">
              {card.secondary}
            </span>
          )}
          <span className="mt-auto">
            <Change card={card} />
          </span>
        </a>
      ))}
    </Panel>
  );
}

function NeedsAttention() {
  const total = needsAttention.reduce((sum, group) => sum + group.total, 0);
  return (
    <Panel aria-labelledby="needs-attention">
      <PanelHeading id="needs-attention" aside={`${total} items`}>
        Needs attention
      </PanelHeading>
      <div className="divide-y divide-line">
        {needsAttention.map((group) => (
          <section key={group.key} aria-labelledby={`group-${group.key}`}>
            <div className="flex items-baseline justify-between gap-3 bg-surface-sunken px-4 py-2 sm:px-5">
              <h3
                id={`group-${group.key}`}
                className="text-table font-semibold text-ink"
              >
                {group.label}
                <span className="ml-2 font-normal text-ink-muted tabular-nums">
                  {group.total}
                </span>
              </h3>
              {group.total > group.rows.length && (
                <a
                  href="#"
                  className="shrink-0 text-table font-medium whitespace-nowrap text-ink-link hover:underline"
                >
                  Show all {group.total}
                </a>
              )}
            </div>
            <ul className="divide-y divide-line">
              {group.rows.map((row) => (
                <li
                  key={row.id + row.title}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-surface-hover sm:px-5 lg:grid-cols-[5.5rem_1fr_auto_auto]"
                >
                  <RecordRef id={row.id} className="col-span-2 lg:col-span-1" />
                  <div className="col-span-2 min-w-0 lg:col-span-1">
                    <a
                      href="#"
                      className="block text-body leading-snug font-medium text-ink hover:underline"
                    >
                      {row.title}
                    </a>
                    <p className="truncate text-table text-ink-muted">
                      {row.detail}
                    </p>
                  </div>
                  <div className="flex flex-col items-start text-table lg:items-end">
                    <span className="text-ink-muted tabular-nums">
                      {row.age}
                    </span>
                    {row.escalated && (
                      <span className="inline-flex items-center gap-1 font-semibold text-status-attention">
                        <StatusGlyph kind="attention" size={13} />
                        {row.escalated}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={buttonClass("secondary", "sm")}
                  >
                    {row.action}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}

function StatusChart() {
  const total = statusDistribution.reduce((sum, s) => sum + s.count, 0);
  return (
    <Panel aria-labelledby="status-chart">
      <PanelHeading id="status-chart" aside={`${total} initiatives`}>
        By status
      </PanelHeading>
      <div className="px-4 py-4 sm:px-5">
        <div
          role="img"
          aria-label={statusDistribution
            .map((s) => `${s.label} ${s.count}`)
            .join(", ")}
          className="flex h-3 w-full gap-[2px] overflow-hidden rounded-[2px]"
        >
          {statusDistribution.map((s) => (
            <span
              key={s.kind}
              style={{ flexGrow: s.count }}
              className={cx("h-full", STATUS_KIND_CLASSES[s.kind].fill)}
            />
          ))}
        </div>
        <ul className="mt-4 flex flex-col">
          {statusDistribution.map((s) => (
            <li key={s.kind}>
              <a
                href="#"
                className="-mx-2 grid grid-cols-[1fr_auto_3rem] items-center gap-3 rounded-control px-2 py-1.5 hover:bg-surface-hover"
              >
                <StatusBadge kind={s.kind} label={s.label} bare />
                <span className="text-right text-table font-semibold text-ink tabular-nums">
                  {s.count}
                </span>
                <span className="text-right text-table text-ink-muted tabular-nums">
                  {Math.round((s.count / total) * 100)}%
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function OutcomeChart() {
  const total = outcomeDistribution.reduce((sum, o) => sum + o.count, 0);
  const max = Math.max(...outcomeDistribution.map((o) => o.count));
  return (
    <Panel aria-labelledby="outcome-chart">
      <PanelHeading id="outcome-chart" aside={`${total} closed`}>
        Outcomes
      </PanelHeading>
      <ul className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        {outcomeDistribution.map((o) => (
          <li key={o.label}>
            <a href="#" className="group block">
              <span className="flex items-baseline justify-between gap-3 text-table">
                <span className="text-ink group-hover:underline">
                  {o.label}
                </span>
                <span className="font-semibold text-ink tabular-nums">
                  {o.count}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="mt-1 block h-1.5 rounded-[2px] bg-surface-sunken"
              >
                <span
                  className="block h-full rounded-[2px] bg-brand"
                  style={{ width: `${(o.count / max) * 100}%` }}
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-4 py-3 text-caption text-ink-muted sm:px-5">
        Outcome is recorded separately from status. A completed initiative can
        still be unsuccessful.
      </p>
    </Panel>
  );
}

function RecentlyCompleted() {
  return (
    <Panel aria-labelledby="recently-completed">
      <PanelHeading
        id="recently-completed"
        aside={
          <a href="#" className="font-medium text-ink-link hover:underline">
            View all
          </a>
        }
      >
        Recently completed
      </PanelHeading>
      <ul className="divide-y divide-line">
        {recentlyCompleted.map((item) => (
          <li
            key={item.id}
            className="flex items-start gap-3 px-4 py-3 hover:bg-surface-hover sm:px-5"
          >
            <span className="mt-1 text-status-done">
              <StatusGlyph kind="done" />
            </span>
            <div className="min-w-0 flex-1">
              <a
                href="#"
                className="text-body leading-snug font-medium text-ink hover:underline"
              >
                {item.title}
              </a>
              <p className="flex flex-wrap gap-x-3 text-table text-ink-muted">
                <RecordRef id={item.id} />
                <span>{item.lead}</span>
                <span>Outcome: {item.outcome}</span>
              </p>
            </div>
            <span className="shrink-0 text-table text-ink-muted tabular-nums">
              {item.closed}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function UpcomingDeadlines() {
  return (
    <Panel aria-labelledby="upcoming-deadlines">
      <PanelHeading
        id="upcoming-deadlines"
        aside={
          <a href="#" className="font-medium text-ink-link hover:underline">
            Open calendar
          </a>
        }
      >
        Upcoming deadlines
      </PanelHeading>
      <ul className="divide-y divide-line">
        {upcomingDeadlines.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-[4.75rem_1fr] gap-3 px-4 py-3 hover:bg-surface-hover sm:px-5"
          >
            <span className="pt-0.5 text-table font-semibold text-ink tabular-nums">
              {item.date}
            </span>
            <div className="min-w-0">
              <a
                href="#"
                className="text-body leading-snug font-medium text-ink hover:underline"
              >
                {item.title}
              </a>
              <p className="flex flex-wrap gap-x-3 text-table text-ink-muted">
                <RecordRef id={item.id} />
                <span>{item.kind}</span>
                <span>{item.owner}</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default function DashboardPrototype() {
  return (
    <PrototypeShell
      current="home"
      user={people.owen}
      leadership
      notifications={3}
    >
      <div className="flex max-w-[90rem] flex-col gap-5">
        <header className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <h1 className="font-display text-title font-extrabold tracking-[-0.015em] text-ink">
              Home Dashboard
            </h1>
            <p className="text-table text-ink-muted">
              All committees, through Friday, October 30
            </p>
          </div>
          <FilterBar />
        </header>

        <SummaryStrip />

        <div className="grid items-start gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <NeedsAttention />
          </div>
          <div className="flex flex-col gap-5">
            <StatusChart />
            <OutcomeChart />
          </div>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <RecentlyCompleted />
          <UpcomingDeadlines />
        </div>
      </div>
    </PrototypeShell>
  );
}
