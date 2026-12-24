import { Panel } from "./panel";
import { Skeleton } from "./skeleton";

/** A panel whose content is still loading. `label` names it for screen readers. */
export function PanelSkeleton({
  rows = 4,
  label,
}: {
  rows?: number;
  label: string;
}) {
  return (
    <Panel>
      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        <span className="sr-only">Loading {label}</span>
        <Skeleton className="h-5 w-40" />
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    </Panel>
  );
}

/** A list, form or settings page while it loads: a title, then one panel. */
export function ListSkeleton() {
  return (
    <div data-testid="page-skeleton" className="flex flex-col gap-5">
      <Skeleton className="h-8 w-56 max-w-full" />
      <PanelSkeleton rows={8} label="page" />
    </div>
  );
}

/** A record page while it loads: a title, then two columns of panels. */
export function RecordSkeleton() {
  return (
    <div data-testid="page-skeleton" className="flex flex-col gap-5">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-8 w-80 max-w-full" />
      <div className="grid gap-5 lg:grid-cols-2">
        <PanelSkeleton rows={5} label="record" />
        <PanelSkeleton rows={5} label="history" />
      </div>
    </div>
  );
}
