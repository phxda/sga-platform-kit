import { ArrowDownIcon, ArrowUpIcon, DashIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { cx } from "@/lib/cx";
import { CARD_COPY, cardHref, changeText, type CardKey } from "@/lib/dashboard";
import type { Filters } from "@/lib/filters";
import type { DashboardCard } from "@/lib/metrics";
import { STATUS_KIND_CLASSES } from "@/lib/status-kinds";

function Change({ card, note }: { card: DashboardCard; note: string }) {
  const { delta, direction } = card.change;
  const text = changeText(delta);
  if (text === null) return null;
  const Icon =
    direction === "up"
      ? ArrowUpIcon
      : direction === "down"
        ? ArrowDownIcon
        : DashIcon;
  return (
    <span className="flex items-center gap-1 text-caption text-ink-muted">
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span>
        {text}
        {/* Screen readers always hear what the change compares with. */}
        <span
          className={cx("sr-only", direction !== "same" && "2xl:not-sr-only")}
        >
          {" "}
          vs. {note}
        </span>
      </span>
    </span>
  );
}

/**
 * The seven summary cards as one ruled strip (DESIGN.md: "one continuous ruled panel of
 * figures"). Each card opens the list of exactly the records it counts.
 */
export function SummaryStrip({
  cards,
  filters,
  previousName,
}: {
  cards: DashboardCard[];
  filters: Filters;
  /** What the change compares with, e.g. "Spring 2026". */
  previousName: string;
}) {
  const pending = cards.find((c) => c.key === "communications_pending");
  const shown = cards.filter(
    (c): c is DashboardCard & { key: CardKey } =>
      c.key !== "communications_pending",
  );
  return (
    <Panel
      aria-labelledby="summary-heading"
      className="grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4 xl:grid-cols-7"
    >
      <h2 id="summary-heading" className="sr-only">
        Summary
      </h2>
      {shown.map((card, index) => {
        const copy = CARD_COPY[card.key];
        return (
          <div
            key={card.key}
            data-testid="summary-card"
            data-metric={card.key}
            className={cx(
              "group relative flex min-h-28 flex-col gap-1 bg-surface px-4 py-3.5 hover:bg-surface-hover",
              // The last card fills the row on phones and tablets.
              index === shown.length - 1 && "col-span-2 xl:col-span-1",
            )}
          >
            <Link
              href={cardHref(card.key, filters)}
              className="flex items-start gap-1.5 rounded-control text-table font-medium text-ink-muted after:absolute after:inset-0 group-hover:text-ink xl:min-h-10"
            >
              {copy.glyph && (
                <span
                  className={cx("mt-[3px]", STATUS_KIND_CLASSES[copy.glyph].fg)}
                >
                  <StatusGlyph kind={copy.glyph} size={14} />
                </span>
              )}
              <span>
                {copy.label}
                <span className="sr-only">: {card.value ?? 0}</span>
              </span>
            </Link>
            <span
              aria-hidden="true"
              data-testid="card-value"
              className="font-display text-figure font-semibold tracking-[-0.02em] text-ink tabular-nums"
            >
              {card.value ?? 0}
            </span>
            {card.key === "communications_active" && pending && (
              // Its own link, above the card's: pending responses open their own list.
              <Link
                href={cardHref("communications_pending", filters)}
                data-testid="card-secondary"
                className="relative z-10 -mt-1 self-start rounded-control text-table text-ink-muted hover:text-ink hover:underline"
              >
                <span className="tabular-nums">{pending.value ?? 0}</span>{" "}
                awaiting a reply
              </Link>
            )}
            <span className="mt-auto">
              <Change card={card} note={previousName} />
            </span>
          </div>
        );
      })}
    </Panel>
  );
}
