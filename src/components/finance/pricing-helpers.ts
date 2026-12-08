import type { CatalogConcept } from "@/lib/finance/queries";
import { formatDate } from "@/lib/finance/format";
import { CATEGORY_LABELS, UNIT_LABELS } from "./catalog-labels";
import type { PricingConcept } from "./PricingForms";

/** Rows for the pricing tables (active concepts only). */
export function pricingConcepts(catalog: CatalogConcept[]): PricingConcept[] {
  return catalog.filter((c) => c.active).map((c) => ({
    id: c.id,
    name: c.name,
    unit: UNIT_LABELS[c.unit] ?? c.unit,
    category: CATEGORY_LABELS[c.category] ?? c.category,
    currency: c.current?.currency ?? c.upcoming[0]?.currency ?? "USD",
    currentMinor: c.current?.unitPriceMinor ?? null,
    upcoming: c.upcoming[0] ? { minor: c.upcoming[0].unitPriceMinor, currency: c.upcoming[0].currency, from: formatDate(c.upcoming[0].effectiveFrom, "short")! } : null,
  }));
}

