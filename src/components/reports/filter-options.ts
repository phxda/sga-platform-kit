import type { FilterBarOptions } from "@/components/filters/filter-bar";
import type { InitiativeListOptions } from "@/server/queries/initiative-list";

/** The shared filter bar's choices on the Reports tab (standard reports and the builder). */
export function reportFilterOptions(
  options: InitiativeListOptions,
): FilterBarOptions {
  return {
    committee: options.committees.map((c) => ({ value: c.id, label: c.name })),
    member: options.members.map((m) => ({ value: m.id, label: m.name })),
    status: options.statuses
      .filter((s) => !s.isArchived)
      .map((s) => ({ value: s.id, label: s.label })),
    outcome: options.outcomes.map((o) => ({ value: o.id, label: o.label })),
    department: options.departments.map((d) => ({
      value: d.id,
      label: d.name,
    })),
    contact: options.contacts.map((c) => ({ value: c.id, label: c.name })),
  };
}
