// The shared filter contract (ARCHITECTURE.md 7). Every list, card, chart and report takes
// this object; it lives in the URL so views can be shared and reloaded. Ids use z.guid():
// the demo seed's ids are valid Postgres uuids but not RFC 4122 variants, which z.uuid()
// refuses.

import { z } from "zod";

const ids = z.array(z.guid()).default([]);

export const filtersSchema = z.object({
  /** Start of the period; the default is the start of the current term. */
  from: z.iso.date().optional(),
  /** End of the period; the default is the end of the current term. */
  to: z.iso.date().optional(),
  /** committees.id, Executive included. */
  committee: ids,
  /** members.id ("Senator or individual"). */
  member: ids,
  /** initiative_statuses.id */
  status: ids,
  /** outcomes.id */
  outcome: ids,
  /** departments.id */
  department: ids,
  /** contacts.id ("stakeholder") */
  contact: ids,
});

export type Filters = z.infer<typeof filtersSchema>;
