import { describe, expect, it } from "vitest";
import {
  hasCommunicationParams,
  parseCommunicationParams,
} from "./communication-views";

const G = "21af38fa-ae0f-f9c6-b38b-72ba34efc0b8";

describe("parseCommunicationParams", () => {
  it("reads the list's own params and ignores junk", () => {
    const p = parseCommunicationParams({
      commStatus: `${G},nope,${G}`,
      channel: G,
      q: "  reading room ",
      page: "3",
    });
    expect(p).toEqual({
      status: [G],
      channel: [G],
      q: "reading room",
      page: 3,
    });
    expect(hasCommunicationParams(p)).toBe(true);
  });

  it("defaults to no narrowing", () => {
    const p = parseCommunicationParams(new URLSearchParams());
    expect(p).toEqual({ status: [], channel: [], q: "", page: 1 });
    expect(hasCommunicationParams(p)).toBe(false);
  });
});
