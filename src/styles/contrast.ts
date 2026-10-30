/**
 * WCAG contrast checking for the colour tokens in tokens.css.
 * Run with `pnpm check:contrast` (also part of `pnpm verify` via the unit tests).
 */

export type Theme = "light" | "dark";
export type ThemedColor = Record<Theme, string>;
export type TokenMap = Record<string, ThemedColor>;

/** Surfaces that ordinary interface text can sit on. */
export const SURFACES = [
  "canvas",
  "surface",
  "surface-sunken",
  "surface-raised",
  "surface-hover",
  "surface-selected",
] as const;

export const TEXT = [
  "ink",
  "ink-muted",
  "ink-subtle",
  "ink-link",
  "ink-danger",
] as const;

export const STATUS_KINDS_FOR_TOKENS = [
  "proposed",
  "planned",
  "active",
  "attention",
  "paused",
  "done",
  "discontinued",
] as const;

const SIDEBAR_BACKGROUNDS = [
  "sidebar",
  "sidebar-hover",
  "sidebar-active",
] as const;

/** WCAG AA: 4.5:1 for text, 3:1 for non-text UI (borders, focus rings, glyph-only marks). */
export const AA_TEXT = 4.5;
export const AA_NON_TEXT = 3;

export interface PairRule {
  foreground: string;
  background: string;
  minimum: number;
  why: string;
}

/** Tokens that never carry meaning on their own and need no contrast. */
export const DECORATIVE_TOKENS = ["line", "scrim", "shadow"] as const;

function each(
  foregrounds: readonly string[],
  backgrounds: readonly string[],
  minimum: number,
  why: string,
): PairRule[] {
  return foregrounds.flatMap((foreground) =>
    backgrounds.map((background) => ({ foreground, background, minimum, why })),
  );
}

/** Every foreground/background pair the interface uses. */
export const PAIR_RULES: PairRule[] = [
  ...each(TEXT, SURFACES, AA_TEXT, "text on any surface"),
  ...STATUS_KINDS_FOR_TOKENS.flatMap((kind) => [
    ...each(
      [`status-${kind}`],
      [`status-${kind}-tint`],
      AA_TEXT,
      "status label on its badge",
    ),
    ...each(
      [`status-${kind}`],
      SURFACES,
      AA_TEXT,
      "status label or glyph on any surface",
    ),
  ]),
  ...each(["on-brand"], ["brand", "brand-hover"], AA_TEXT, "primary button"),
  ...each(["brand"], SURFACES, AA_NON_TEXT, "selected marks and button edges"),
  ...each(
    ["on-sidebar", "on-sidebar-muted"],
    SIDEBAR_BACKGROUNDS,
    AA_TEXT,
    "sidebar labels",
  ),
  ...each(
    ["spirit"],
    SIDEBAR_BACKGROUNDS,
    AA_NON_TEXT,
    "active-tab marker and focus on the sidebar",
  ),
  ...each(["on-danger"], ["danger"], AA_TEXT, "abandon button"),
  ...each(["danger"], SURFACES, AA_NON_TEXT, "abandon button edge"),
  ...each(["focus"], SURFACES, AA_NON_TEXT, "focus ring"),
  ...each(["line-strong"], SURFACES, AA_NON_TEXT, "control borders"),
];

/** Pull every `--sga-*: light-dark(a, b)` declaration out of a stylesheet. */
export function parseTokens(css: string): TokenMap {
  const tokens: TokenMap = {};
  const pattern = /--sga-([a-z0-9-]+):\s*light-dark\(/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(css)) !== null) {
    const start = pattern.lastIndex;
    let depth = 1;
    let index = start;
    while (index < css.length && depth > 0) {
      if (css[index] === "(") depth += 1;
      if (css[index] === ")") depth -= 1;
      index += 1;
    }
    const inner = css.slice(start, index - 1);
    const [light, dark] = splitTopLevel(inner);
    if (light === undefined || dark === undefined) {
      throw new Error(`--sga-${match[1]} needs two light-dark() values`);
    }
    tokens[match[1]] = { light: light.trim(), dark: dark.trim() };
  }
  return tokens;
}

function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

/** Parse an opaque `#rrggbb` colour. Anything else is rejected. */
export function parseHex(color: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) {
    throw new Error(`Expected an opaque #rrggbb colour, got "${color}"`);
  }
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance(color: string): number {
  const [r, g, b] = parseHex(color).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [lighter, darker] = a > b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
}

export interface PairResult extends PairRule {
  theme: Theme;
  ratio: number;
  passes: boolean;
}

export function checkPairs(
  tokens: TokenMap,
  rules: PairRule[] = PAIR_RULES,
): PairResult[] {
  const results: PairResult[] = [];
  for (const rule of rules) {
    const fg = tokens[rule.foreground];
    const bg = tokens[rule.background];
    if (!fg) throw new Error(`Unknown token --sga-${rule.foreground}`);
    if (!bg) throw new Error(`Unknown token --sga-${rule.background}`);
    for (const theme of ["light", "dark"] as const) {
      const ratio = contrastRatio(fg[theme], bg[theme]);
      results.push({
        ...rule,
        theme,
        ratio,
        passes: ratio >= rule.minimum,
      });
    }
  }
  return results;
}

/** Colour tokens that appear in no pair rule and are not marked decorative. */
export function uncheckedTokens(
  tokens: TokenMap,
  rules: PairRule[] = PAIR_RULES,
): string[] {
  const covered = new Set<string>(DECORATIVE_TOKENS);
  for (const rule of rules) {
    covered.add(rule.foreground);
    covered.add(rule.background);
  }
  return Object.keys(tokens).filter((name) => !covered.has(name));
}
