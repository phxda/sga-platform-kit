// The access matrix of ARCHITECTURE.md section 5.2 as one table, the single source for
// e2e/permissions.spec.ts. The spec generates one test per cell from this table, and a
// separate test fails when the table and the architecture document or `permissions.ts`
// disagree, so a new matrix row without a test (or a changed cell) cannot slip through.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  TIER_CAPABILITIES,
  TIERS,
  type Capability,
  type Tier,
} from "../../src/lib/permissions";

export { TIERS, type Tier };

/**
 * What a tier gets in a row. `no` nothing; `yes` the plain capability; the others scope it:
 * `owned` initiatives the member originated, leads or supports; `originated` only ones they
 * originated; `committee` also the committees they lead; `any` everything; `own` only their
 * own items; `all` everyone's.
 */
export type Cell =
  | "no"
  | "yes"
  | "owned"
  | "originated"
  | "committee"
  | "any"
  | "own"
  | "all"
  | "finance"
  | "minutes";

export const MATRIX_ROWS = [
  "view_records",
  "create_initiative",
  "edit_initiative",
  "abandon_initiative",
  "log_records",
  "request_update",
  "calendar",
  "senator_report",
  "committee_report",
  "reports_tab",
  "administer",
  "committee_roster",
  "assign_liaisons",
  "edit_any_record",
  "personal_notebook",
  "shared_notebook",
  "finance",
  "minutes",
] as const;
export type MatrixRowId = (typeof MATRIX_ROWS)[number];

export type MatrixRow = {
  id: MatrixRowId;
  /** The "Key" column of the architecture table, backticked names joined by commas. */
  keys: string;
  /** Capabilities any one of which makes the tier's cell something other than `no`. */
  capabilities: readonly Capability[];
  /** Viewer, Executive, Senator, Committee Lead, Leadership. */
  cells: readonly [Cell, Cell, Cell, Cell, Cell];
};

export const MATRIX: readonly MatrixRow[] = [
  {
    id: "view_records",
    keys: "view_records",
    capabilities: ["view_records"],
    cells: ["yes", "yes", "yes", "yes", "yes"],
  },
  {
    id: "create_initiative",
    keys: "create_initiative",
    capabilities: ["create_initiative"],
    cells: ["no", "no", "yes", "yes", "yes"],
  },
  {
    id: "edit_initiative",
    keys: "edit_owned_initiative,edit_committee_initiative,edit_any_initiative",
    capabilities: [
      "edit_owned_initiative",
      "edit_committee_initiative",
      "edit_any_initiative",
    ],
    cells: ["no", "no", "owned", "committee", "any"],
  },
  {
    id: "abandon_initiative",
    keys: "abandon_own_initiative,abandon_any_initiative",
    capabilities: ["abandon_own_initiative", "abandon_any_initiative"],
    cells: ["no", "no", "originated", "originated", "any"],
  },
  {
    id: "log_records",
    keys: "log_records",
    capabilities: ["log_records"],
    cells: ["no", "yes", "yes", "yes", "yes"],
  },
  {
    id: "request_update",
    keys: "request_update_committee,request_update_any",
    capabilities: ["request_update_committee", "request_update_any"],
    cells: ["no", "no", "no", "committee", "any"],
  },
  {
    id: "calendar",
    keys: "view_all_calendars",
    capabilities: ["view_all_calendars"],
    cells: ["own", "own", "own", "own", "all"],
  },
  {
    id: "senator_report",
    keys: "own_senator_report",
    capabilities: ["own_senator_report"],
    cells: ["no", "no", "yes", "yes", "yes"],
  },
  {
    id: "committee_report",
    keys: "committee_report_own,committee_report_any",
    capabilities: ["committee_report_own", "committee_report_any"],
    cells: ["no", "no", "no", "committee", "any"],
  },
  {
    id: "reports_tab",
    keys: "reports_tab",
    capabilities: ["reports_tab"],
    cells: ["no", "no", "no", "no", "yes"],
  },
  {
    id: "administer",
    keys: "administer",
    capabilities: ["administer"],
    cells: ["no", "no", "no", "no", "yes"],
  },
  {
    id: "committee_roster",
    keys: "manage_committee_roster,administer",
    capabilities: ["manage_committee_roster", "administer"],
    cells: ["no", "no", "no", "committee", "any"],
  },
  {
    id: "assign_liaisons",
    keys: "assign_relationship_owners",
    capabilities: ["assign_relationship_owners"],
    cells: ["no", "no", "no", "yes", "yes"],
  },
  {
    id: "edit_any_record",
    keys: "edit_any_record",
    capabilities: ["edit_any_record"],
    cells: ["no", "no", "no", "no", "yes"],
  },
  {
    id: "personal_notebook",
    keys: "none",
    capabilities: [],
    cells: ["own", "own", "own", "own", "own"],
  },
  {
    id: "shared_notebook",
    keys: "read_shared_notebooks",
    capabilities: ["read_shared_notebooks"],
    cells: ["own", "own", "own", "own", "all"],
  },
  {
    id: "finance",
    keys: "finance_access",
    capabilities: ["finance_access"],
    cells: ["finance", "finance", "finance", "finance", "yes"],
  },
  {
    id: "minutes",
    keys: "log_records,edit_any_record",
    // Leadership reads everything by `edit_any_record`; the others upload with `log_records`
    // (Viewer excepted) and read only their own and their committees' minutes.
    capabilities: ["edit_any_record"],
    cells: ["minutes", "minutes", "minutes", "minutes", "yes"],
  },
];

export const cellOf = (row: MatrixRowId, tier: Tier): Cell => {
  const found = MATRIX.find((r) => r.id === row)!;
  return found.cells[TIERS.indexOf(tier)]!;
};

/**
 * Rows of the architecture table with no UI to test yet, by their "Key" column. None now:
 * Finance (`finance_access`) got its cells in task 11.6, minutes in task 12.4.
 */
export const ROWS_WITHOUT_UI_YET: readonly string[] = [];

/**
 * The "Key" column of every row of the access matrix table in ARCHITECTURE.md section 5.2,
 * except the rows in ROWS_WITHOUT_UI_YET.
 */
export function architectureKeys(): string[] {
  const text = readFileSync(
    resolve(__dirname, "../../ARCHITECTURE.md"),
    "utf8",
  );
  const start = text.indexOf("### 5.2 Final access matrix");
  const end = text.indexOf("`TIER_CAPABILITIES`", start);
  const rows = text
    .slice(start, end)
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2); // header and separator
  return rows
    .map((line) => {
      const cells = line.split("|").slice(1, -1);
      const key = cells[cells.length - 1]!;
      const names = [...key.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!);
      // The roster row names its Leadership route in prose: "(Leadership via `administer`)".
      return names.length > 0 ? names.join(",") : "none";
    })
    .filter((keys) => !ROWS_WITHOUT_UI_YET.includes(keys));
}

/** Problems between the table above and `permissions.ts`; empty when they agree. */
export function matrixProblems(): string[] {
  const problems: string[] = [];
  for (const row of MATRIX) {
    TIERS.forEach((tier, i) => {
      const holds = row.capabilities.some((c) =>
        TIER_CAPABILITIES[tier].includes(c),
      );
      const cell = row.cells[i]!;
      // The notebook rows: everyone has their own; "all" is the Leadership extra.
      const granted =
        row.id === "personal_notebook"
          ? cell === "own"
          : row.id === "shared_notebook"
            ? (cell === "all") === holds
            : row.id === "calendar"
              ? (cell === "all") === holds
              : row.id === "finance" || row.id === "minutes"
                ? // Leadership holds it by tier; the others only through a Finance position.
                  (cell === "yes") === holds
                : (cell !== "no") === holds;
      if (!granted)
        problems.push(
          `${row.id} / ${tier}: "${cell}" disagrees with permissions.ts`,
        );
    });
  }
  return problems;
}
