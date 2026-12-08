import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { loadCatalog } from "@/lib/finance/queries";
import { decimalToMilli, milliToDecimal } from "@/lib/finance/money";
import { SectionTitle } from "@/components/finance/ui";
import { TemplateEditor, type TemplateDraft } from "@/components/finance/TemplateEditor";

export default async function TemplateEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFinance("catalog");
  const { id } = await params;
  const [catalog, tpl] = await Promise.all([loadCatalog(), id === "nueva" ? null : prisma.finTemplate.findUnique({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } } } })]);
  if (id !== "nueva" && !tpl) notFound();
  const initial: TemplateDraft = tpl
    ? {
        id: tpl.id,
        name: tpl.name,
        description: tpl.description ?? "",
        appliesTo: tpl.appliesTo,
        active: tpl.active,
        items: tpl.items.map((i) => ({
          conceptId: i.conceptId,
          qty: i.quantity === null ? "" : milliToDecimal(decimalToMilli(i.quantity.toString())).replace(".", ","),
          included: i.included,
          installments: String(i.installments),
          percents: i.installmentPercents ?? "",
          interval: String(i.installmentIntervalMonths),
          dueOffset: i.dueOffsetDays === null ? "" : String(i.dueOffsetDays),
          estimated: i.estimated,
          note: i.note ?? "",
        })),
      }
    : { id: null, name: "", description: "", appliesTo: "barrel", active: true, items: [] };
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle>{tpl ? `Editar plantilla · ${tpl.name}` : "Nueva plantilla"}</SectionTitle>
      {tpl && <p className="text-sm text-ink-soft">Los cambios solo afectan a las próximas aplicaciones: los cargos ya generados con esta plantilla no cambian.</p>}
      <TemplateEditor initial={initial} concepts={catalog.map((c) => ({ id: c.id, name: c.name, active: c.active, defaultQuantityMilli: c.defaultQuantityMilli }))} />
    </div>
  );
}
