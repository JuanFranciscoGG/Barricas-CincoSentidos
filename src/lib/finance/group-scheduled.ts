import type { ChargeView, CurrencyCode, IsoDate } from "./types";

/** Future estimates folded by concept, so 11 monthly fees read as one line, not eleven. */
export interface ScheduledGroup {
  key: string;
  label: string;
  periodLabel: string | null;
  productionLabel: string | null;
  currency: CurrencyCode;
  count: number;
  total: number;
  /** The amount of each item when they are all equal (the usual case for installments). */
  each: number | null;
  firstDue: IsoDate | null;
  lastDue: IsoDate | null;
}

const INSTALLMENT_SUFFIX = /\s*\(cuota \d+ de \d+\)$/;

export function groupScheduled(items: ChargeView[]): ScheduledGroup[] {
  const groups = new Map<string, ScheduledGroup>();
  for (const c of items) {
    const label = c.conceptLabel.replace(INSTALLMENT_SUFFIX, "");
    const key = [c.conceptKey, label, c.periodLabel ?? "", c.productionLabel ?? "", c.currency].join("|");
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { key, label, periodLabel: c.periodLabel, productionLabel: c.productionLabel, currency: c.currency, count: 1, total: c.amount, each: c.amount, firstDue: c.dueDate, lastDue: c.dueDate });
      continue;
    }
    g.count++;
    g.total += c.amount;
    if (g.each !== c.amount) g.each = null;
    if (c.dueDate && (!g.firstDue || c.dueDate < g.firstDue)) g.firstDue = c.dueDate;
    if (c.dueDate && (!g.lastDue || c.dueDate > g.lastDue)) g.lastDue = c.dueDate;
  }
  return [...groups.values()].sort((a, b) => (a.firstDue ?? "9999").localeCompare(b.firstDue ?? "9999"));
}
