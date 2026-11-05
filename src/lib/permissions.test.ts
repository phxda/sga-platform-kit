// @vitest-environment node
//
// Task 1.3: the access matrix in code. TIER_CAPABILITIES must match the SQL mirror
// (private.tier_capabilities, read from the migrations), the "Key" column of the matrix in
// ARCHITECTURE.md, and every capability named in a policy or helper. The row-level rules
// themselves are proven against the database by supabase/tests/1*-*.test.sql.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  type Access,
  type Capability,
  CAPABILITIES,
  CAPABILITY_LABELS,
  NO_ACCESS,
  TIER_CAPABILITIES,
  TIERS,
  type Tier,
  can,
  canAbandonInitiative,
  canEditCommunication,
  canRequestUpdate,
  canEditInitiative,
  capabilitiesFor,
  parseAccess,
} from "./permissions";

const root = fileURLToPath(new URL("../../", import.meta.url));
const migrationsDir = join(root, "supabase/migrations");
const migrations = readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(join(migrationsDir, file), "utf8"));
const allSql = migrations.join("\n");

/** The body of the latest definition of private.tier_capabilities in the migrations. */
function sqlTierCapabilities(): Record<string, string[]> {
  const bodies = [
    ...allSql.matchAll(
      /create (?:or replace )?function private\.tier_capabilities\s*\([\s\S]*?\$\$([\s\S]*?)\$\$/g,
    ),
  ].map(([, body]) => body);
  expect(
    bodies.length,
    "private.tier_capabilities in a migration",
  ).toBeGreaterThan(0);
  const body = bodies[bodies.length - 1];
  const tiers: Record<string, string[]> = {};
  for (const [, tier, list] of body.matchAll(
    /when '(\w+)' then array\[([\s\S]*?)\]/g,
  )) {
    tiers[tier] = [...list.matchAll(/'(\w+)'/g)].map(([, name]) => name);
  }
  return tiers;
}

const sorted = (values: readonly string[]) => [...values].sort();

describe("TIER_CAPABILITIES", () => {
  it("matches private.tier_capabilities in SQL, tier by tier", () => {
    const sql = sqlTierCapabilities();
    expect(Object.keys(sql).sort()).toEqual([...TIERS].sort());
    for (const tier of TIERS) {
      expect(sorted(sql[tier]), tier).toEqual(sorted(TIER_CAPABILITIES[tier]));
    }
  });

  it("is cumulative from Viewer to Leadership", () => {
    for (let i = 1; i < TIERS.length; i++) {
      const lower = TIER_CAPABILITIES[TIERS[i - 1]];
      const higher = TIER_CAPABILITIES[TIERS[i]];
      expect(higher.length).toBeGreaterThan(lower.length);
      for (const capability of lower) expect(higher).toContain(capability);
    }
  });

  it("gives Leadership every capability (D3) and lists each capability once", () => {
    expect(sorted(TIER_CAPABILITIES.leadership)).toEqual(sorted(CAPABILITIES));
    expect(new Set(CAPABILITIES).size).toBe(CAPABILITIES.length);
    expect(CAPABILITIES).toHaveLength(21);
  });

  it("keeps the D1/D2/D4 tier boundaries", () => {
    expect(TIER_CAPABILITIES.viewer).toEqual(["view_records"]);
    expect(TIER_CAPABILITIES.executive).not.toContain("create_initiative");
    expect(TIER_CAPABILITIES.executive).toContain("log_records");
    expect(TIER_CAPABILITIES.senator).toContain("create_initiative");
    expect(TIER_CAPABILITIES.committee_lead).not.toContain("reports_tab");
    expect(TIER_CAPABILITIES.committee_lead).not.toContain("administer");
  });

  it("gives finance_access by tier to Leadership only (task 11.1)", () => {
    for (const tier of TIERS)
      expect(TIER_CAPABILITIES[tier].includes("finance_access"), tier).toBe(
        tier === "leadership",
      );
  });
});

describe("capability names elsewhere", () => {
  it("matches the Key column of the access matrix in ARCHITECTURE.md", () => {
    const architecture = readFileSync(join(root, "ARCHITECTURE.md"), "utf8");
    const start = architecture.indexOf("### 5.2 Final access matrix");
    const end = architecture.indexOf("`TIER_CAPABILITIES` (cumulative)", start);
    expect(start).toBeGreaterThan(-1);
    const keys = architecture
      .slice(start, end)
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .map((line) => line.split("|").at(-2) ?? "")
      .flatMap((cell) =>
        [...cell.matchAll(/`([a-z_]+)`/g)].map(([, key]) => key),
      );
    expect(sorted([...new Set(keys)])).toEqual(sorted(CAPABILITIES));
  });

  it("names only known capabilities in migrations", () => {
    const named = [
      ...allSql.matchAll(/has_capability\('(\w+)'\)/g),
      ...allSql.matchAll(/'(\w+)' = any \(v_caps\)/g),
    ].map(([, name]) => name);
    expect(named.length).toBeGreaterThan(20);
    const unknown = named.filter(
      (name) => !(CAPABILITIES as readonly string[]).includes(name),
    );
    expect(unknown).toEqual([]);
  });
});

describe("CAPABILITY_LABELS", () => {
  it("names every capability in words, never the code", () => {
    for (const capability of CAPABILITIES) {
      const label = CAPABILITY_LABELS[capability];
      expect(label, capability).toMatch(/^[A-Z]/);
      expect(label, capability).not.toMatch(/_/);
    }
  });
});

describe("capabilitiesFor", () => {
  it("is the union of the tiers' capabilities (D1)", () => {
    expect(capabilitiesFor([])).toEqual([]);
    expect(capabilitiesFor(["viewer", "senator"])).toEqual([
      ...TIER_CAPABILITIES.senator,
    ]);
    expect(capabilitiesFor(["leadership", "viewer"])).toEqual([
      ...CAPABILITIES,
    ]);
  });

  it("returns capabilities in canonical order", () => {
    const result = capabilitiesFor(["committee_lead", "executive"]);
    expect(result).toEqual(
      CAPABILITIES.filter((c) => TIER_CAPABILITIES.committee_lead.includes(c)),
    );
  });
});

const AA = "11111111-1111-4111-8111-111111111111";
const SS = "22222222-2222-4222-8222-222222222222";
const ME = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";

function accessFor(tiers: Tier[], extra: Partial<Access> = {}): Access {
  return {
    memberId: ME,
    tiers,
    capabilities: capabilitiesFor(tiers),
    leadCommitteeIds: [],
    committeeIds: [],
    ...extra,
  };
}

describe("parseAccess", () => {
  it("reads my_access() jsonb", () => {
    const access = parseAccess({
      member_id: ME,
      tiers: ["committee_lead"],
      capabilities: TIER_CAPABILITIES.committee_lead,
      lead_committee_ids: [AA],
      committee_ids: [AA, SS],
    });
    expect(access).toEqual({
      memberId: ME,
      tiers: ["committee_lead"],
      capabilities: [...TIER_CAPABILITIES.committee_lead],
      leadCommitteeIds: [AA],
      committeeIds: [AA, SS],
    });
  });

  it("drops unknown tiers and capabilities", () => {
    const access = parseAccess({
      member_id: ME,
      tiers: ["viewer", "superuser"],
      capabilities: ["view_records", "delete_everything", 7],
      lead_committee_ids: null,
      committee_ids: [AA, 3],
    });
    expect(access.tiers).toEqual(["viewer"]);
    expect(access.capabilities).toEqual(["view_records"]);
    expect(access.leadCommitteeIds).toEqual([]);
    expect(access.committeeIds).toEqual([AA]);
  });

  it("keeps finance_access that my_access() adds for a Finance position", () => {
    // A Senator holding a position in the Finance committee: the database adds the
    // capability to the tier's set (private.current_capabilities).
    const access = parseAccess({
      member_id: ME,
      tiers: ["senator"],
      capabilities: [...TIER_CAPABILITIES.senator, "finance_access"],
      lead_committee_ids: [],
      committee_ids: [AA],
    });
    expect(can(access, "finance_access")).toBe(true);
    expect(can(access, "administer")).toBe(false);
    expect(can(accessFor(["senator"]), "finance_access")).toBe(false);
    expect(can(accessFor(["committee_lead"]), "finance_access")).toBe(false);
    expect(can(accessFor(["leadership"]), "finance_access")).toBe(true);
  });

  it("gives no access without an active member", () => {
    expect(parseAccess(null)).toEqual(NO_ACCESS);
    expect(parseAccess("x")).toEqual(NO_ACCESS);
    expect(
      parseAccess({
        member_id: null,
        tiers: ["leadership"],
        capabilities: CAPABILITIES,
      }),
    ).toEqual(NO_ACCESS);
  });
});

describe("can", () => {
  it("answers plain capabilities per tier", () => {
    const expected: Record<Tier, Capability[]> = {
      viewer: ["view_records"],
      executive: ["view_records", "log_records"],
      senator: ["create_initiative", "own_senator_report"],
      committee_lead: ["assign_relationship_owners", "create_initiative"],
      leadership: ["administer", "reports_tab", "read_shared_notebooks"],
    };
    for (const tier of TIERS) {
      const access = accessFor([tier]);
      for (const capability of expected[tier])
        expect(can(access, capability), `${tier} ${capability}`).toBe(true);
    }
    expect(can(accessFor(["senator"]), "reports_tab")).toBe(false);
    expect(can(accessFor(["executive"]), "create_initiative")).toBe(false);
    expect(can(accessFor(["committee_lead"]), "administer")).toBe(false);
  });

  it("scopes committee capabilities to the committees a member leads", () => {
    const lead = accessFor(["committee_lead"], { leadCommitteeIds: [AA] });
    expect(can(lead, "request_update_committee")).toBe(true);
    expect(can(lead, "request_update_committee", { committeeIds: [AA] })).toBe(
      true,
    );
    expect(can(lead, "request_update_committee", { committeeIds: [SS] })).toBe(
      false,
    );
    expect(
      can(lead, "manage_committee_roster", { committeeIds: [SS, AA] }),
    ).toBe(true);
    expect(can(lead, "committee_report_own", { committeeIds: [] })).toBe(false);
  });

  it("lets the 'any' capability answer a scoped question", () => {
    const leadership = accessFor(["leadership"]);
    expect(
      can(leadership, "request_update_committee", { committeeIds: [SS] }),
    ).toBe(true);
    expect(
      can(leadership, "manage_committee_roster", { committeeIds: [SS] }),
    ).toBe(true);
    expect(
      can(leadership, "edit_committee_initiative", { committeeIds: [] }),
    ).toBe(true);
  });

  it("is false for everything without an active member", () => {
    for (const capability of CAPABILITIES)
      expect(can(NO_ACCESS, capability)).toBe(false);
    expect(
      can({ ...accessFor(["leadership"]), memberId: null }, "administer"),
    ).toBe(false);
  });
});

describe("record-level mirrors", () => {
  const initiative = {
    originatingMemberId: OTHER,
    memberOwnerIds: [] as string[],
    committeeOwnerIds: [] as string[],
    committeeIds: [] as string[],
  };

  it("canEditInitiative follows private.can_edit_initiative", () => {
    const senator = accessFor(["senator"]);
    expect(canEditInitiative(senator, initiative)).toBe(false);
    expect(
      canEditInitiative(senator, { ...initiative, originatingMemberId: ME }),
    ).toBe(true);
    expect(
      canEditInitiative(senator, { ...initiative, memberOwnerIds: [ME] }),
    ).toBe(true);
    expect(
      canEditInitiative(
        { ...senator, committeeIds: [SS] },
        { ...initiative, committeeOwnerIds: [SS], committeeIds: [SS] },
      ),
    ).toBe(true);

    const executive = accessFor(["executive"]);
    expect(
      canEditInitiative(executive, {
        ...initiative,
        originatingMemberId: ME,
        memberOwnerIds: [ME],
      }),
    ).toBe(false);

    const lead = accessFor(["committee_lead"], { leadCommitteeIds: [AA] });
    expect(canEditInitiative(lead, { ...initiative, committeeIds: [AA] })).toBe(
      true,
    );
    expect(canEditInitiative(lead, { ...initiative, committeeIds: [SS] })).toBe(
      false,
    );

    expect(canEditInitiative(accessFor(["leadership"]), initiative)).toBe(true);
  });

  it("canRequestUpdate follows private.can_request_update", () => {
    const requestable = { committeeIds: [AA] };
    expect(canRequestUpdate(accessFor(["leadership"]), requestable)).toBe(true);
    const lead = accessFor(["committee_lead"], { leadCommitteeIds: [AA] });
    expect(canRequestUpdate(lead, requestable)).toBe(true);
    expect(canRequestUpdate(lead, { committeeIds: [SS] })).toBe(false);
    expect(canRequestUpdate(lead, { committeeIds: [] })).toBe(false);
    expect(canRequestUpdate(accessFor(["senator"]), requestable)).toBe(false);
    expect(canRequestUpdate(accessFor(["executive"]), requestable)).toBe(false);
  });

  it("canAbandonInitiative allows only the originator, or Leadership (D7)", () => {
    expect(canAbandonInitiative(accessFor(["senator"]), initiative)).toBe(
      false,
    );
    expect(
      canAbandonInitiative(accessFor(["senator"]), { originatingMemberId: ME }),
    ).toBe(true);
    expect(
      canAbandonInitiative(
        accessFor(["committee_lead"], { leadCommitteeIds: [AA] }),
        { originatingMemberId: OTHER },
      ),
    ).toBe(false);
    expect(
      canAbandonInitiative(accessFor(["executive"]), {
        originatingMemberId: ME,
      }),
    ).toBe(false);
    expect(canAbandonInitiative(accessFor(["leadership"]), initiative)).toBe(
      true,
    );
  });

  it("canEditCommunication follows private.can_edit_communication", () => {
    const communication = {
      createdBy: OTHER,
      responsibleMemberId: OTHER,
      participantIds: [] as string[],
    };
    const executive = accessFor(["executive"]);
    expect(canEditCommunication(executive, communication)).toBe(false);
    expect(
      canEditCommunication(executive, { ...communication, createdBy: ME }),
    ).toBe(true);
    expect(
      canEditCommunication(executive, {
        ...communication,
        responsibleMemberId: ME,
      }),
    ).toBe(true);
    expect(
      canEditCommunication(executive, {
        ...communication,
        participantIds: [ME],
      }),
    ).toBe(true);
    expect(
      canEditCommunication(accessFor(["viewer"]), {
        ...communication,
        createdBy: ME,
      }),
    ).toBe(false);
    expect(canEditCommunication(accessFor(["leadership"]), communication)).toBe(
      true,
    );
  });
});
