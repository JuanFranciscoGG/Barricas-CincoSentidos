import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext, loadExistingCharges } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { SectionTitle } from "@/components/finance/ui";
import { BatchForm } from "@/components/finance/BatchForm";

export default async function BatchPage() {
  await requireFinance("charge");
  const [ctx, existing] = await Promise.all([loadEntryContext(), loadExistingCharges({ periodStart: { not: null } })]);
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle>Mantenimiento anual en lote</SectionTitle>
      <p className="text-sm text-ink-soft max-w-3xl">Genera el concepto periódico (por defecto, mantenimiento) para todas las barricas con cliente activo. Revisá la vista previa: podés excluir barricas o cambiar el precio de una en particular sin tocar el catálogo.</p>
      <BatchForm ctx={ctx} existing={existing} today={todayInArgentina()} />
    </div>
  );
}
