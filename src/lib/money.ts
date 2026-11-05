// Money helpers (task 11.2). The database stores whole cents in an integer column; people
// type and read dollars. Client-safe and pure.

/** The largest amount a finance request can hold: Postgres `integer` cents ($21,474,836.47). */
export const MAX_CENTS = 2_147_483_647;

/**
 * "1,250.50", "$1250", "1250.5", ".75" -> whole cents. Returns null for anything that is not
 * a plain non-negative dollar amount: blank, negative, letters, more than two decimals,
 * misplaced thousands separators, or beyond what the database can hold.
 */
export function parseDollarsToCents(input: string): number | null {
  const text = input.trim().replace(/^\$\s*/, "");
  if (text === "") return null;
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const whole = match[1];
  const frac = match[2];
  if (whole === undefined && frac === undefined) return null;
  const dollars = whole ? Number(whole.replace(/,/g, "")) : 0;
  const cents = frac ? Number(frac.padEnd(2, "0")) : 0;
  const total = dollars * 100 + cents;
  return Number.isSafeInteger(total) && total <= MAX_CENTS ? total : null;
}

const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 125050 -> "$1,250.50". */
export function formatCents(cents: number): string {
  return USD.format(Math.round(cents) / 100);
}

/** 125050 -> "1250.50": the value for an amount input, without symbol or separators. */
export function centsToInputValue(cents: number): string {
  const whole = Math.trunc(cents / 100);
  const frac = String(Math.abs(cents) % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}
