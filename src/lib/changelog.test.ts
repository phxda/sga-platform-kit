import { describe, expect, it } from "vitest";
import { describeChanges, SYSTEM_ACTOR, type AuditEntry } from "./changelog";
import type { CustomFieldDef } from "./custom-fields/types";

let nextId = 1;
function entry(partial: Partial<AuditEntry>): AuditEntry {
  return {
    id: nextId++,
    occurredAt: "2026-10-26T20:12:00Z",
    actorName: "Maya Okafor",
    tableName: "initiatives",
    rowId: "row-1",
    action: "update",
    field: null,
    oldValue: null,
    newValue: null,
    oldDisplay: null,
    newDisplay: null,
    ...partial,
  };
}

const line = (e: AuditEntry, defs: CustomFieldDef[] = []) => {
  const [c] = describeChanges([e], { defs });
  return `${c!.actor} ${c!.change}`;
};

describe("describeChanges", () => {
  it("reads a status change the way the spec words it", () => {
    expect(
      line(
        entry({
          field: "status_id",
          oldDisplay: "Planned",
          newDisplay: "In Progress",
        }),
      ),
    ).toBe("Maya Okafor changed status from Planned to In Progress");
  });

  it("names creation, owners and the system", () => {
    expect(line(entry({ action: "insert", newDisplay: "INI-0042" }))).toBe(
      "Maya Okafor created the initiative",
    );
    expect(
      line(
        entry({
          tableName: "initiative_owners",
          action: "insert",
          newDisplay: "Grace Liu (supporter)",
        }),
      ),
    ).toBe("Maya Okafor added Grace Liu as a supporter");
    expect(
      line(
        entry({
          tableName: "initiative_owners",
          action: "delete",
          oldDisplay: "Student Services (lead)",
          actorName: null,
        }),
      ),
    ).toBe(`${SYSTEM_ACTOR} removed Student Services as a lead`);
  });

  it("names the owner whose role changed from that owner's earlier row", () => {
    const changes = describeChanges([
      entry({
        tableName: "initiative_owners",
        rowId: "owner-1",
        field: "role",
        oldDisplay: "supporter",
        newDisplay: "lead",
      }),
      entry({
        tableName: "initiative_owners",
        rowId: "owner-1",
        action: "insert",
        newDisplay: "Grace Liu (supporter)",
      }),
    ]);
    expect(changes[0]!.change).toBe("changed Grace Liu from supporter to lead");
  });

  it("formats dates American-style and handles set and cleared values", () => {
    expect(
      line(
        entry({
          field: "target_date",
          oldDisplay: "2026-12-11",
          newDisplay: "2027-01-15",
        }),
      ),
    ).toBe(
      "Maya Okafor changed target completion date from Dec 11, 2026 to Jan 15, 2027",
    );
    expect(line(entry({ field: "start_date", newDisplay: "2026-10-12" }))).toBe(
      "Maya Okafor set start date to Oct 12, 2026",
    );
    expect(line(entry({ field: "outcome_id", oldDisplay: "Successful" }))).toBe(
      "Maya Okafor cleared outcome (was Successful)",
    );
    expect(
      line(
        entry({ field: "title", oldDisplay: "Old name", newDisplay: "New" }),
      ),
    ).toBe("Maya Okafor changed title from “Old name” to “New”");
  });

  it("says prose changed without quoting it", () => {
    expect(
      line(
        entry({
          field: "progress_summary",
          oldValue: null,
          newValue: "Met the library.",
          newDisplay: "Met the library.",
        }),
      ),
    ).toBe("Maya Okafor added the progress summary");
    expect(
      line(
        entry({
          field: "handoff_notes",
          oldValue: "Ask Elena",
          newValue: "Ask Elena first",
        }),
      ),
    ).toBe("Maya Okafor updated the handoff notes");
    expect(
      line(entry({ field: "notes", oldValue: "Something", newValue: null })),
    ).toBe("Maya Okafor cleared the notes");
  });

  it("labels custom fields by their definition and formats their values", () => {
    const def: CustomFieldDef = {
      id: "def-1",
      entity: "initiative",
      key: "funding",
      label: "Funding source",
      fieldType: "single_select",
      options: [
        { value: "grant", label: "Grant" },
        { value: "fees", label: "Student fees" },
      ],
      required: false,
      helpText: null,
      sortOrder: 0,
      isArchived: false,
    } as CustomFieldDef;
    expect(
      line(
        entry({
          field: "custom_fields.funding",
          oldValue: "grant",
          newValue: "fees",
        }),
        [def],
      ),
    ).toBe("Maya Okafor changed Funding source from Grant to Student fees");
  });
});
