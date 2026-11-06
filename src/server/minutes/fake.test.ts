import { describe, expect, it } from "vitest";
import { minutesExtractionSchema } from "@/lib/minutes";
import { extractMinutes } from "./extract";
import {
  createFakeMinutesClient,
  fakeExtractionEnabled,
  fakeItemsFrom,
} from "./fake";

describe("the end-to-end stand-in for the AI service", () => {
  it("is off unless a local environment asks for it", () => {
    expect(fakeExtractionEnabled({})).toBe(false);
    expect(fakeExtractionEnabled({ MINUTES_FAKE_EXTRACTION: "1" })).toBe(false);
    expect(
      fakeExtractionEnabled({
        APP_ENV: "production",
        MINUTES_FAKE_EXTRACTION: "1",
      }),
    ).toBe(false);
    expect(
      fakeExtractionEnabled({
        APP_ENV: "local",
        MINUTES_FAKE_EXTRACTION: "1",
      }),
    ).toBe(true);
  });

  it("reads TASK and INITIATIVE lines into items of the real shape", () => {
    const items = fakeItemsFrom(
      "Notes\nTASK: Email the Registrar | Jordan Lee | 2026-12-01 | Reading period\nINITIATIVE: Mentoring | | |",
    );
    expect(minutesExtractionSchema.parse({ items }).items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      kind: "task",
      title: "Email the Registrar",
      ownerName: "Jordan Lee",
      dueDate: "2026-12-01",
      description: "Reading period",
    });
    expect(items[1]).toMatchObject({ kind: "initiative", ownerName: "" });
  });

  it("answers extractMinutes like the real service", async () => {
    const result = await extractMinutes(
      createFakeMinutesClient(),
      { kind: "text", text: "TASK: Book a room | | 2026-12-01 | " },
      {
        model: "m",
        today: "2026-11-06",
        meetingDate: "2026-11-02",
        committeeName: "Finance",
      },
    );
    expect(result.extraction.items.map((i) => i.title)).toEqual([
      "Book a room",
    ]);
  });
});
