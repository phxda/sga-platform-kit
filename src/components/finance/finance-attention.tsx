import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateShort } from "@/lib/dates";
import { FINANCE_KIND } from "@/lib/finance";
import { formatCents } from "@/lib/money";
import type {
  FinanceAttentionRow,
  FinanceSummary,
} from "@/server/queries/finance";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function Row({ row }: { row: FinanceAttentionRow }) {
  return (
    <li
      data-testid="finance-attention-row"
      className="flex flex-col gap-1 px-4 py-3 sm:px-5"
    >
      <Link
        href={`/finance/${row.ref}`}
        className="text-body leading-snug font-medium break-words text-ink hover:underline"
      >
        {row.title}
      </Link>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
        <RecordRef id={row.ref} />
        <span className="tabular-nums">
          {formatCents(row.requestedAmountCents)}
        </span>
        {row.sgaContactName && <span>{row.sgaContactName}</span>}
      </p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge
          kind={FINANCE_KIND[row.statusKind]}
          label={row.statusLabel}
          size="sm"
        />
        {row.daysOverdue !== null && row.dueDate && (
          <span className="inline-flex items-center gap-2">
            <StatusBadge kind="attention" label="Past due" size="sm" />
            <span className="text-caption text-ink-muted">
              Due {formatDateShort(row.dueDate)}, {days(row.daysOverdue)} ago
            </span>
          </span>
        )}
        {row.daysStalled !== null && (
          <span className="inline-flex items-center gap-2">
            <StatusBadge kind="paused" label="Stalled" size="sm" />
            <span className="text-caption text-ink-muted">
              {days(row.daysStalled)} in this status
            </span>
          </span>
        )}
      </p>
    </li>
  );
}

/** My Work: finance requests the member is the SGA contact for that are overdue or stalled. */
export function MyFinanceRequests({ rows }: { rows: FinanceAttentionRow[] }) {
  return (
    <Panel aria-labelledby="my-finance">
      <PanelHeading
        id="my-finance"
        aside={
          <span className="tabular-nums">{rows.length} need attention</span>
        }
      >
        Finance requests
      </PanelHeading>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-table text-ink-muted sm:px-5">
          Requests you are the SGA contact for appear here when they are past
          due or stalled.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <Row key={r.id} row={r} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col gap-0.5 bg-surface px-4 py-3">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="font-display text-lead font-semibold tabular-nums">
        {value}
      </dd>
    </div>
  );
}

/** The Home Dashboard's Finance block. */
export function FinanceBlock({ summary }: { summary: FinanceSummary }) {
  return (
    <div data-testid="finance-block">
      <Panel aria-labelledby="finance-block">
        <PanelHeading
          id="finance-block"
          aside={
            <Link href="/finance" className="hover:underline">
              Open Finance
            </Link>
          }
        >
          Finance
        </PanelHeading>
        <dl className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-5">
          <Figure label="Open requests" value={summary.open} />
          <Figure label="Past due" value={summary.overdue} />
          <Figure label="Stalled" value={summary.stalled} />
          <Figure
            label="Awaiting decision"
            value={formatCents(summary.pendingCents)}
          />
          <Figure
            label="Approved, unpaid"
            value={formatCents(summary.approvedUnpaidCents)}
          />
        </dl>
        {summary.attention.length === 0 ? (
          <p className="px-4 py-4 text-table text-ink-muted sm:px-5">
            No finance request is past due or stalled.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {summary.attention.map((r) => (
              <Row key={r.id} row={r} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
