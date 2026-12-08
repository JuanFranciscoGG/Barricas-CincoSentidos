import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { loadCatalog, loadOwnerPricing, loadOwnersWithSpecialPrices } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { SectionTitle } from "@/components/finance/ui";
import { OwnerPicker, OwnerPricingEditor } from "@/components/finance/PricingForms";
import { pricingConcepts } from "@/components/finance/pricing-helpers";

export default async function SpecialPricesPage({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const s = await requireFinance("view");
  const canEdit = s.perms.has("catalog");
  const { cliente } = await searchParams;
  const today = todayInArgentina();
  const [owners, catalog, withSpecial] = await Promise.all([
    prisma.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, email: true, assignments: { where: { endedAt: null }, select: { barrel: { select: { number: true } } } } } }),
    loadCatalog(today),
    loadOwnersWithSpecialPrices(),
  ]);
  const owner = cliente ? owners.find((o) => o.id === cliente) ?? null : null;
  const pricing = owner ? await loadOwnerPricing(owner.id) : null;
  const options = owners.map((o) => ({ id: o.id, label: o.name, hint: [o.assignments.map((a) => a.barrel.number).join(", "), o.email].filter(Boolean).join(" · ") }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/dashboard/finanzas/catalogo" className="text-xs text-ink-faint hover:text-ink">← Precios generales</Link>
        <SectionTitle>Precios especiales</SectionTitle>
        <p className="text-sm text-ink-soft max-w-3xl">
          Elegí un cliente y configurá lo que paga distinto del precio general: un descuento para todo, o por concepto un precio fijo
          o un porcentaje de descuento. Lo que no toques queda con el precio general.
        </p>
      </div>

      <div className="max-w-md flex flex-col gap-1.5">
        <label htmlFor="sp-owner" className="text-[0.65rem] font-medium uppercase tracking-[0.16em] text-ink-faint">Cliente</label>
        <OwnerPicker owners={options} value={owner?.id ?? ""} />
        {withSpecial.length > 0 && (
          <p className="text-xs text-ink-faint">
            Ya tienen precios especiales:{" "}
            {withSpecial.map((o, i) => (
              <span key={o.id}>
                {i > 0 && ", "}
                <Link href={`/dashboard/finanzas/catalogo/especiales?cliente=${o.id}`} className="underline hover:text-ink">{o.name}</Link>
              </span>
            ))}
          </p>
        )}
      </div>

      {cliente && !owner && <p className="text-sm text-sev-high">No se encontró el cliente.</p>}
      {owner && pricing && (
        <OwnerPricingEditor key={owner.id} ownerId={owner.id} ownerName={owner.name} concepts={pricingConcepts(catalog)} initial={pricing} canEdit={canEdit} />
      )}
    </div>
  );
}
