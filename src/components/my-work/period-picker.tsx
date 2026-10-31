"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { useUrlState } from "@/components/filters/use-url-state";

/** The Senator report's period, kept in the URL as `from` and `to` like every other view. */
export function PeriodPicker({
  query,
  period,
}: {
  /** The search string the page rendered with. */
  query: string;
  period: { from: string; to: string };
}) {
  const { apply } = useUrlState(query);
  return (
    <div className="grid gap-3 sm:grid-cols-2 sm:max-w-md">
      <DatePicker
        label="From"
        value={period.from}
        onValueChange={(value) =>
          value && apply((params) => params.set("from", value))
        }
      />
      <DatePicker
        label="To"
        value={period.to}
        onValueChange={(value) =>
          value && apply((params) => params.set("to", value))
        }
      />
    </div>
  );
}
