// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AA_NON_TEXT,
  AA_TEXT,
  checkPairs,
  contrastRatio,
  parseTokens,
  uncheckedTokens,
} from "./contrast";

const css = readFileSync(join(import.meta.dirname, "tokens.css"), "utf8");
const tokens = parseTokens(css);

describe("contrast maths", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // #767676 on white is the classic 4.54:1 AA threshold grey.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("rejects colours it cannot measure", () => {
    expect(() => contrastRatio("rgb(0 0 0 / 0.5)", "#ffffff")).toThrow();
  });
});

describe("design tokens", () => {
  it("defines both a light and a dark value for every colour token", () => {
    expect(Object.keys(tokens).length).toBeGreaterThan(30);
    for (const [name, value] of Object.entries(tokens)) {
      expect(value.light, name).not.toBe("");
      expect(value.dark, name).not.toBe("");
    }
  });

  it("checks every colour token (or marks it decorative)", () => {
    expect(uncheckedTokens(tokens)).toEqual([]);
  });

  const results = checkPairs(tokens);

  it("checks text pairs at 4.5:1 and UI pairs at 3:1", () => {
    expect(results.some((r) => r.minimum === AA_TEXT)).toBe(true);
    expect(results.some((r) => r.minimum === AA_NON_TEXT)).toBe(true);
  });

  it.each(["light", "dark"] as const)(
    "every text/background pair passes WCAG AA in the %s theme",
    (theme) => {
      const failures = results
        .filter((r) => r.theme === theme && !r.passes)
        .map(
          (r) =>
            `--sga-${r.foreground} on --sga-${r.background}: ${r.ratio.toFixed(2)} < ${r.minimum} (${r.why})`,
        );
      expect(failures).toEqual([]);
    },
  );
});
