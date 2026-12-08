import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { ChargeForm } from "@/components/finance/ChargeForm";
import { SectionTitle } from "@/components/finance/ui";

export default async function NewChargePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireFinance("charge");
  const sp = await searchParams;
  const ctx = await loadEntryContext();
  const barrelId = sp.barrel ?? sp.barrica;
  const activeOwners = ctx.barrels.find((b) => b.id === barrelId)?.owners.filter((o) => o.active) ?? [];
  const soleOwner = activeOwners[0]?.ownerId; // first active owner; the form shows the split
  // "Gastos de producción": preselect the first production concept.
  const conceptId = sp.concepto ?? (sp.tipo === "produccion" ? ctx.concepts.find((c) => c.attachTo === "production")?.id : undefined);
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>Generar cargo</SectionTitle>
      <p className="text-sm text-ink-soft max-w-3xl">
        El precio sugerido es el precio general, o el precio especial o descuento del cliente si tiene. Si lo cambiás, el cambio vale solo para este cargo.
        Los cargos que se cobran una vez por barrica, por vino o por período no se pueden generar dos veces.
      </p>
      <ChargeForm ctx={ctx} today={todayInArgentina()} initial={{ ownerId: sp.owner ?? sp.cliente ?? soleOwner, barrelId, productionId: sp.production, conceptId }} />
    </div>
  );
}
