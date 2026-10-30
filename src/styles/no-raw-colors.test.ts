// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");
const ALLOWED = new Set(["styles/tokens.css"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

describe("design tokens only", () => {
  it("keeps raw colour values out of everything but tokens.css", () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => !ALLOWED.has(relative(SRC, file)))
      .flatMap((file) => {
        const text = readFileSync(file, "utf8");
        const matches =
          text.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/g) ??
          [];
        return matches.map((match) => `${relative(SRC, file)}: ${match}`);
      });
    expect(offenders).toEqual([]);
  });
});
