/**
 * `new Date("2026-09-12")` parses as UTC midnight, which then renders as the
 * previous day in any timezone behind UTC — a real off-by-one bug for every
 * date coming from an `<input type="date">`. Parse it as a local calendar
 * date instead.
 */
export function parseLocalDate(yyyyMmDd: string): Date {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function todayLocalMidnight(): Date {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}

/** yyyy-mm-dd of a local calendar date, for `<input type="date">` default values. */
export function toDateInputValue(d: Date | null | undefined): string {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// es-AR on Node/ICU formats times as 12-hour WITHOUT "a. m./p. m." ("05:17" for 17:17), so
// every date-time shown to people goes through these: 24-hour clock, Argentina time.
const AR_TZ = "America/Argentina/Buenos_Aires";

/** "11/12/2026, 17:17" */
export function formatDateTime(d: Date | string | number): string {
  return new Date(d).toLocaleString("es-AR", { timeZone: AR_TZ, hourCycle: "h23", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** "17:17" */
export function formatTime(d: Date | string | number): string {
  return new Date(d).toLocaleTimeString("es-AR", { timeZone: AR_TZ, hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
}
