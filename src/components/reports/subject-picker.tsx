"use client";

import { useUrlState } from "@/components/filters/use-url-state";
import { Select } from "@/components/ui/select";

/**
 * Picks whose report the Reports tab shows (a Senator, or a committee). The choice is the
 * `subject` param, so a report is a link like every other view.
 */
export function SubjectPicker({
  query,
  label,
  placeholder,
  options,
  value,
}: {
  /** The search string the page rendered with. */
  query: string;
  label: string;
  placeholder: string;
  options: { value: string; label: string }[];
  value?: string;
}) {
  const { apply } = useUrlState(query);
  return (
    <div className="max-w-sm print:hidden">
      <Select
        label={label}
        placeholder={placeholder}
        options={options}
        value={value}
        onValueChange={(next) => apply((params) => params.set("subject", next))}
      />
    </div>
  );
}
