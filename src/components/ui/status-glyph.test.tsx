import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STATUS_KINDS } from "@/lib/status-kinds";
import { StatusGlyph } from "./status-glyph";

describe("StatusGlyph", () => {
  it("draws a different shape for every status kind", () => {
    const shapes = STATUS_KINDS.map((kind) => {
      const { container } = render(<StatusGlyph kind={kind} />);
      const svg = container.querySelector("svg");
      expect(svg?.getAttribute("data-glyph")).toBe(kind);
      return svg?.innerHTML;
    });
    expect(new Set(shapes).size).toBe(STATUS_KINDS.length);
  });

  it("is decorative, paints in currentColor and honours size", () => {
    const { container } = render(<StatusGlyph kind="attention" size={20} />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("width")).toBe("20");
    expect(svg.innerHTML).toContain("currentColor");
    expect(svg.innerHTML).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
});
