// Pure helpers (safe for both server and browser bundles).
export const DAY_MS = 86_400_000;

/** Same formula the portal uses for "días en crianza". Null when no start date was recorded. */
export function agingDays(startDate: Date | string | null, now: Date = new Date()): number | null {
  if (!startDate) return null;
  const start = typeof startDate === "string" ? new Date(startDate) : startDate;
  if (Number.isNaN(start.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - start.getTime()) / DAY_MS));
}

/**
 * Whole calendar months elapsed since the start date: the month only turns
 * over on its monthly anniversary (Feb 1 → May 1 is exactly 3). A start on
 * the 29th–31st reaches its anniversary on the last day of shorter months.
 * 0 when no valid start date was recorded or it lies in the future.
 */
export function agingMonths(startDate: Date | string | null, now: Date = new Date()): number {
  if (!startDate) return 0;
  const start = typeof startDate === "string" ? new Date(startDate) : startDate;
  if (Number.isNaN(start.getTime()) || now < start) return 0;
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  const lastDayOfNowMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (now.getDate() < start.getDate() && now.getDate() < lastDayOfNowMonth) months -= 1;
  return Math.max(0, months);
}

/**
 * Educational aging stage for the "QUÉ PASA AHORA" card — keys of the
 * aging_band entries in prisma/seed.ts. Four contiguous stages with no upper
 * limit: the last one keeps applying however long the aging runs.
 */
export function agingBandKeyFor(monthsAging: number): string | null {
  if (monthsAging < 0) return null;
  if (monthsAging < 3) return "band-0-3-months";
  if (monthsAging < 6) return "band-3-6-months";
  if (monthsAging < 10) return "band-6-10-months";
  return "band-10-plus-months";
}
