"use client";

import { useUrlState } from "@/components/filters/use-url-state";
import { SegmentedControl } from "@/components/ui/tabs";
import { SCOPE_LABELS, type Scope } from "@/lib/initiative-views";

/** "Led by me / Involving me / My committee / All initiatives", kept in the URL as `scope`. */
export function ScopeSwitch({
  query,
  scopes,
  value,
}: {
  query: string;
  scopes: Scope[];
  value: Scope;
}) {
  const { apply } = useUrlState(query);
  return (
    <SegmentedControl
      label="Show initiatives"
      value={value}
      options={scopes.map((s) => ({ value: s, label: SCOPE_LABELS[s] }))}
      onValueChange={(next) =>
        apply((p) => {
          p.set("scope", next);
          p.delete("page");
        })
      }
    />
  );
}
