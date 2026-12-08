/**
 * Money and quantity arithmetic for the finance module. Pure, no I/O.
 *
 * - Amounts are integers in MINOR units (cents). Never floats.
 * - Quantities are integers in MILLI units (3 decimals: 225 L = 225000).
 * - Exchange rates are decimal strings scaled to 8 decimals with BigInt math.
 * - Rounding is half-up (away from zero for positives), applied once per line.
 */

export type IsoDate = string;

const MAX_MINOR = 9e14; // ~ 9 billion units per amount: far beyond any real charge, safe for Number math.

/** Normalises user input ("1.907,36", "1907.36", "1907,36", "US$ 60") to a plain decimal string, or null. */
function normaliseDecimal(raw: string, maxDecimals: number): string | null {
  let s = String(raw ?? "").trim().replace(/[\s$A-Za-z]/g, "");
  if (!s) return null;
  if (s.startsWith("-")) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Both present: the last one is the decimal separator.
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    s = s.split(thou).join("");
    if (dec === ",") s = s.replace(",", ".");
  } else if (lastComma >= 0) {
    if (s.indexOf(",") !== lastComma) s = s.split(",").join(""); // "1,000,000"
    else s = s.replace(",", ".");
  } else if (lastDot >= 0) {
    const dots = s.split(".").length - 1;
    const after = s.length - lastDot - 1;
    // "1.907" / "1.500" (es-AR thousands) vs "19.07" / "0.375": one dot followed by exactly 3 digits is
    // a thousands separator unless the integer part is 0. Staff are told to type decimals with a comma.
    const intPart = s.slice(0, lastDot);
    if (dots > 1 || (after === 3 && (maxDecimals < 3 || !/^0*$/.test(intPart)))) s = s.split(".").join("");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [, frac = ""] = s.split(".");
  if (frac.length > maxDecimals) return null;
  return s;
}

/** Parses an amount typed by staff into minor units. Rejects negatives and more than 2 decimals. */
export function parseMoney(raw: string): number | null {
  const s = normaliseDecimal(raw, 2);
  if (s === null) return null;
  const [int, frac = ""] = s.split(".");
  const minor = Number(int) * 100 + Number((frac + "00").slice(0, 2));
  return Number.isSafeInteger(minor) && minor <= MAX_MINOR ? minor : null;
}

/** Parses a quantity (up to 3 decimals) into milli units. */
export function parseQuantity(raw: string): number | null {
  const s = normaliseDecimal(raw, 3);
  if (s === null) return null;
  const [int, frac = ""] = s.split(".");
  const milli = Number(int) * 1000 + Number((frac + "000").slice(0, 3));
  return Number.isSafeInteger(milli) && milli <= 1e12 ? milli : null;
}

/** Minor units -> "1907.36" (for form inputs and decimal columns). */
export function minorToDecimal(minor: number): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Milli units -> "225" / "12.5" (trailing zeros dropped). */
export function milliToDecimal(milli: number): string {
  const int = Math.floor(milli / 1000);
  const frac = String(milli % 1000).padStart(3, "0").replace(/0+$/, "");
  return frac ? `${int}.${frac}` : String(int);
}

/** "225.000" (Prisma Decimal string) -> milli units. */
export function decimalToMilli(d: string | number | { toString(): string }): number {
  const q = parseQuantity(String(d));
  if (q === null) throw new Error(`Invalid quantity ${String(d)}`);
  return q;
}

/** quantity x unit price, rounded half-up to the cent. */
export function lineTotal(qtyMilli: number, unitMinor: number): number {
  const product = BigInt(qtyMilli) * BigInt(unitMinor);
  return Number((product + BigInt(500)) / BigInt(1000));
}

/** Percent of an amount (percent in basis points of a percent: 1500 = 15.00 %), half-up. */
export function percentOf(minor: number, percentHundredths: number): number {
  return Number((BigInt(minor) * BigInt(percentHundredths) + BigInt(5000)) / BigInt(10000));
}

// ---------------------------------------------------------------------------
// Exchange rates
// ---------------------------------------------------------------------------

const RATE_SCALE = BigInt(100000000); // 8 decimals

/** Validates a rate ("1250.5", "0,00081") -> canonical decimal string, or null. */
export function parseRate(raw: string): string | null {
  const s = normaliseDecimal(raw, 8);
  if (s === null) return null;
  if (!/[1-9]/.test(s)) return null; // zero rate
  return s;
}

function rateToScaled(rate: string): bigint {
  const [int, frac = ""] = rate.split(".");
  return BigInt(int) * RATE_SCALE + BigInt((frac + "00000000").slice(0, 8));
}

/**
 * Converts a payment amount into the obligation's currency.
 * `rate` = how many units of the OBLIGATION currency one unit of the PAYMENT currency buys.
 */
export function convertMinor(paymentMinor: number, rate: string): number {
  const scaled = rateToScaled(rate);
  return Number((BigInt(paymentMinor) * scaled + RATE_SCALE / BigInt(2)) / RATE_SCALE);
}

// ---------------------------------------------------------------------------
// Splitting
// ---------------------------------------------------------------------------

/**
 * Splits `total` proportionally to integer `weights` (largest-remainder method), so the parts always
 * add up to exactly `total`. Ties go to the earlier part.
 */
export function splitByWeights(total: number, weights: number[]): number[] {
  if (weights.length === 0) throw new Error("No parts to split into");
  if (weights.some((w) => !Number.isInteger(w) || w < 0)) throw new Error("Invalid weights");
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error("Weights add up to zero");
  const T = BigInt(total);
  const S = BigInt(sum);
  const base = weights.map((w) => (T * BigInt(w)) / S);
  const rema = weights.map((w, i) => ({ i, r: (T * BigInt(w)) % S }));
  let left = total - Number(base.reduce((a, b) => a + b, BigInt(0)));
  rema.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  const parts = base.map(Number);
  for (const { i } of rema) {
    if (left <= 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts;
}

/** Parses "50,50" / "30, 70" percentages (2 decimals) -> hundredths; must add up to 100 %. */
export function parsePercentList(raw: string | null | undefined, count: number): number[] | null {
  if (!raw || !raw.trim()) return Array.from({ length: count }, () => 1); // equal parts
  const parts = raw.split(/[;,\s]+/).filter(Boolean).map((p) => parsePercent(p));
  if (parts.length !== count || parts.some((p) => p === null)) return null;
  const vals = parts as number[];
  return vals.reduce((a, b) => a + b, 0) === 10000 ? vals : null;
}

/** "33.33" / "33,33" -> 3333 (hundredths of a percent). Range 0 < p <= 100. */
export function parsePercent(raw: string): number | null {
  const s = normaliseDecimal(raw.replace("%", ""), 2);
  if (s === null) return null;
  const [int, frac = ""] = s.split(".");
  const v = Number(int) * 100 + Number((frac + "00").slice(0, 2));
  return v > 0 && v <= 10000 ? v : null;
}

// ---------------------------------------------------------------------------
// Dates (calendar dates as YYYY-MM-DD, no time zones)
// ---------------------------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(d: unknown): d is IsoDate {
  if (typeof d !== "string" || !DATE_RE.test(d)) return false;
  const [y, m, day] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}

export function addDays(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

/** Adds months keeping the day, clamped to the month's last day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = d.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
}

/** Date column value (Prisma returns UTC midnight for @db.Date) -> YYYY-MM-DD. */
export function dateToIso(d: Date | null | undefined): IsoDate | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** YYYY-MM-DD -> Date at UTC midnight (what @db.Date columns expect). */
export function isoToDate(d: IsoDate): Date {
  return new Date(`${d}T00:00:00.000Z`);
}
