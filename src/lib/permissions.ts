/**
 * Tiers and capabilities: the access matrix in ARCHITECTURE.md section 5.2, in one place.
 *
 * The database enforces every rule (RLS, the helpers in
 * supabase/migrations/20261030000006_permission_helpers.sql and the abandon guard). The app
 * uses this module only to hide UI the database would refuse and to guard routes, reading
 * the member's access from `my_access()` once per request. `private.tier_capabilities` in
 * SQL mirrors TIER_CAPABILITIES; permissions.test.ts fails when they differ.
 *
 * A member's tiers come from their current positions, and their capabilities are the union
 * of those tiers' capabilities (D1). Positions are data: moving a position to another tier
 * in Settings changes access on the next request, with no deploy.
 *
 * One capability is not only a tier's: `finance_access` (task 11.1) belongs to Leadership
 * and to anyone holding a current position in the Finance committee, of any tier. The
 * database adds it in `private.current_capabilities()`, so it reaches the app through
 * `my_access()`; `capabilitiesFor(tiers)` gives the tier part only.
 */

/** Least to most access (D1). */
export const TIERS = [
  "viewer",
  "executive",
  "senator",
  "committee_lead",
  "leadership",
] as const;

export type Tier = (typeof TIERS)[number];

export const TIER_LABELS: Record<Tier, string> = {
  viewer: "Viewer",
  executive: "Executive",
  senator: "Senator",
  committee_lead: "Committee Lead",
  leadership: "Leadership",
};

/** What each tier adds to the one below it (ARCHITECTURE.md 5.2, `TIER_CAPABILITIES`). */
const ADDED_BY_TIER = {
  viewer: ["view_records"],
  executive: ["log_records"],
  senator: [
    "create_initiative",
    "edit_owned_initiative",
    "abandon_own_initiative",
    "own_senator_report",
  ],
  committee_lead: [
    "edit_committee_initiative",
    "request_update_committee",
    "committee_report_own",
    "manage_committee_roster",
    "assign_relationship_owners",
  ],
  leadership: [
    "edit_any_initiative",
    "abandon_any_initiative",
    "request_update_any",
    "view_all_calendars",
    "committee_report_any",
    "reports_tab",
    "administer",
    "edit_any_record",
    "read_shared_notebooks",
    // Also held by anyone with a current position in the Finance committee, of any tier
    // (task 11.1): `my_access()` adds it, so `can(access, "finance_access")` answers both.
    "finance_access",
  ],
} as const satisfies Record<Tier, readonly string[]>;

export type Capability = (typeof ADDED_BY_TIER)[Tier][number];

/** Every capability, in the order tiers add them. */
export const CAPABILITIES: readonly Capability[] = TIERS.flatMap(
  (tier) => ADDED_BY_TIER[tier],
);

const cumulative = (tier: Tier): readonly Capability[] =>
  TIERS.slice(0, TIERS.indexOf(tier) + 1).flatMap(
    (lower) => ADDED_BY_TIER[lower],
  );

/** Each capability in the words the Profile page shows a member (never the code). */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  view_records:
    "See every initiative, communication, committee, contact and department",
  log_records:
    "Log communications, contacts, departments, decisions, follow-ups and documents",
  create_initiative: "Create initiatives",
  edit_owned_initiative: "Edit initiatives you started, lead or support",
  abandon_own_initiative: "Mark initiatives you started Abandoned",
  own_senator_report: "See your own Senator report",
  edit_committee_initiative: "Edit your committee's initiatives",
  request_update_committee: "Request updates on your committee's initiatives",
  committee_report_own: "Generate your committee's report",
  manage_committee_roster: "Manage your committee's roster",
  assign_relationship_owners: "Assign relationship owners (liaisons)",
  edit_any_initiative: "Edit any initiative",
  abandon_any_initiative: "Mark any initiative Abandoned",
  request_update_any: "Request updates on any initiative",
  view_all_calendars: "See every member's calendar",
  committee_report_any: "Generate any committee's report",
  reports_tab: "Use Reports and Analytics",
  administer: "Administer members, positions and settings",
  edit_any_record:
    "Edit or close anyone's communications, follow-ups, decisions and documents",
  read_shared_notebooks: "Read members' shared notebooks",
  finance_access: "See and manage finance requests",
};

/** Capabilities per tier, cumulative from Viewer to Leadership. */
export const TIER_CAPABILITIES: Record<Tier, readonly Capability[]> = {
  viewer: cumulative("viewer"),
  executive: cumulative("executive"),
  senator: cumulative("senator"),
  committee_lead: cumulative("committee_lead"),
  leadership: cumulative("leadership"),
};

/** The union of the tiers' capabilities (D1), in canonical order. */
export function capabilitiesFor(tiers: readonly Tier[]): Capability[] {
  const held = new Set<Capability>(
    tiers.flatMap((tier) => TIER_CAPABILITIES[tier] ?? []),
  );
  return CAPABILITIES.filter((capability) => held.has(capability));
}

/** The signed-in member's access, as returned by `public.my_access()`. */
export type Access = {
  /** Null when the caller isn't an active member (signed out, invited, deactivated). */
  memberId: string | null;
  tiers: readonly Tier[];
  capabilities: readonly Capability[];
  /** Committees of the member's current Committee Lead-tier positions. */
  leadCommitteeIds: readonly string[];
  /** Every committee the member is affiliated with now (positions and rosters). */
  committeeIds: readonly string[];
};

export const NO_ACCESS: Access = {
  memberId: null,
  tiers: [],
  capabilities: [],
  leadCommitteeIds: [],
  committeeIds: [],
};

const isTier = (value: unknown): value is Tier =>
  (TIERS as readonly unknown[]).includes(value);
const isCapability = (value: unknown): value is Capability =>
  (CAPABILITIES as readonly unknown[]).includes(value);
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

/**
 * Parses the jsonb from `my_access()`. Unknown tiers and capabilities are dropped, so a
 * database ahead of the app never grants UI the app doesn't know about.
 */
export function parseAccess(value: unknown): Access {
  if (typeof value !== "object" || value === null) return NO_ACCESS;
  const row = value as Record<string, unknown>;
  const memberId = typeof row.member_id === "string" ? row.member_id : null;
  if (memberId === null) return NO_ACCESS;
  return {
    memberId,
    tiers: strings(row.tiers).filter(isTier),
    capabilities: strings(row.capabilities).filter(isCapability),
    leadCommitteeIds: strings(row.lead_committee_ids),
    committeeIds: strings(row.committee_ids),
  };
}

/**
 * Committee-scoped capabilities and the capability that grants the same thing for every
 * committee. With a scope, either one answers the question.
 */
const COMMITTEE_SCOPED: Partial<Record<Capability, Capability>> = {
  edit_committee_initiative: "edit_any_initiative",
  request_update_committee: "request_update_any",
  committee_report_own: "committee_report_any",
  manage_committee_roster: "administer",
};

/** The committees a record belongs to (for an initiative, `initiative_committees`). */
export type CommitteeScope = { committeeIds: readonly string[] };

/**
 * Whether the member holds a capability. For a committee-scoped capability with a scope,
 * true when they hold the "any" capability, or the scoped one for a committee they lead:
 * `can(access, "request_update_committee", { committeeIds })` mirrors
 * `private.can_request_update`.
 */
export function can(
  access: Access,
  capability: Capability,
  scope?: CommitteeScope,
): boolean {
  if (access.memberId === null) return false;
  const holds = (c: Capability) => access.capabilities.includes(c);
  const broader = COMMITTEE_SCOPED[capability];
  if (scope === undefined || broader === undefined) return holds(capability);
  if (holds(broader)) return true;
  return (
    holds(capability) &&
    scope.committeeIds.some((id) => access.leadCommitteeIds.includes(id))
  );
}

/** What the app knows about an initiative when deciding whether to offer edit or abandon. */
export type InitiativeFacts = {
  originatingMemberId: string;
  /** Members listed as lead or supporter. */
  memberOwnerIds: readonly string[];
  /** Committees listed as lead or supporter. */
  committeeOwnerIds: readonly string[];
  /** `initiative_committees`: the category's committee plus committee owners. */
  committeeIds: readonly string[];
};

/** Mirrors `private.can_edit_initiative`. */
export function canEditInitiative(
  access: Access,
  initiative: InitiativeFacts,
): boolean {
  const me = access.memberId;
  if (me === null) return false;
  if (can(access, "edit_committee_initiative", initiative)) return true;
  if (!can(access, "edit_owned_initiative")) return false;
  return (
    initiative.originatingMemberId === me ||
    initiative.memberOwnerIds.includes(me) ||
    initiative.committeeOwnerIds.some((id) => access.committeeIds.includes(id))
  );
}

/**
 * Mirrors `private.can_abandon_initiative` (D7): moving into or out of a discontinued
 * status. Leadership any; otherwise only the originator.
 */
export function canAbandonInitiative(
  access: Access,
  initiative: Pick<InitiativeFacts, "originatingMemberId">,
): boolean {
  if (access.memberId === null) return false;
  if (can(access, "abandon_any_initiative")) return true;
  return (
    can(access, "abandon_own_initiative") &&
    initiative.originatingMemberId === access.memberId
  );
}

export type CommunicationFacts = {
  createdBy: string | null;
  responsibleMemberId: string;
  participantIds: readonly string[];
};

/** Mirrors `private.can_edit_communication`. */
export function canEditCommunication(
  access: Access,
  communication: CommunicationFacts,
): boolean {
  const me = access.memberId;
  if (me === null) return false;
  if (can(access, "edit_any_record")) return true;
  return (
    can(access, "log_records") &&
    (communication.createdBy === me ||
      communication.responsibleMemberId === me ||
      communication.participantIds.includes(me))
  );
}

/**
 * Mirrors `private.can_request_update` (task 5.3): Leadership for any initiative, or a
 * Committee Lead for an initiative that belongs to a committee they lead.
 */
export function canRequestUpdate(
  access: Access,
  initiative: Pick<InitiativeFacts, "committeeIds">,
): boolean {
  return can(access, "request_update_committee", {
    committeeIds: initiative.committeeIds,
  });
}
