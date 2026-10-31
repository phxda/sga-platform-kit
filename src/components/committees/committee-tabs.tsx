import Link from "next/link";
import { cx } from "@/lib/cx";
import { TAB_LABELS, type CommitteeTab } from "@/lib/committees";

/** The tabs of one committee page; the open one is `aria-current`. Plain links, so each tab is a URL. */
export function CommitteeTabs({
  committeeId,
  tabs,
  current,
}: {
  committeeId: string;
  tabs: readonly CommitteeTab[];
  current: CommitteeTab;
}) {
  return (
    <nav aria-label="Committee sections" className="mt-4 flex flex-wrap gap-1">
      {tabs.map((t) => (
        <Link
          key={t}
          href={
            t === "members"
              ? `/committees/${committeeId}`
              : `/committees/${committeeId}?tab=${t}`
          }
          aria-current={current === t ? "page" : undefined}
          className={cx(
            "rounded-control px-3 py-1.5 text-table font-semibold",
            current === t
              ? "bg-brand text-on-brand"
              : "text-ink-muted hover:bg-surface-hover hover:text-ink",
          )}
        >
          {TAB_LABELS[t]}
        </Link>
      ))}
    </nav>
  );
}
