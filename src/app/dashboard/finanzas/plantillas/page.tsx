import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { milliToDecimal, decimalToMilli } from "@/lib/finance/money";
import { Empty, QuickLink, SectionTitle } from "@/components/finance/ui";
import { AutoTemplatesForm } from "@/components/finance/AutoTemplatesForm";
import { loadAutoTemplateIds } from "@/lib/finance/auto-charges";

export default async function TemplatesPage() {
  const s = await requireFinance("view");
  const [templates, auto] = await Promise.all([
    prisma.finTemplate.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { items: { orderBy: { sortOrder: "asc" }, include: { concept: { select: { name: true } } } } } }),
    loadAutoTemplateIds(),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle action={s.perms.has("catalog") ? <QuickLink href="/dashboard/finanzas/plantillas/nueva">Nueva plantilla</QuickLink> : undefined}>Plantillas de cobro</SectionTitle>
      <p className="text-sm text-ink-soft max-w-3xl">Una plantilla arma los conceptos habituales (por ejemplo, el primer año de una barrica). Al aplicarla se ve una vista previa editable; nada se registra hasta confirmar, y los conceptos ya cobrados quedan marcados para no duplicarlos.</p>
      <AutoTemplatesForm templates={templates.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name }))} current={auto} editable={s.perms.has("catalog")} />
      {templates.length === 0 && <Empty>No hay plantillas.</Empty>}
      <ul className="grid md:grid-cols-2 gap-4">
        {templates.map((t) => (
          <li key={t.id} className={`border border-line p-4 flex flex-col gap-2 ${t.active ? "" : "opacity-60"}`}>
            <div className="flex justify-between gap-2"><span className="font-medium">{t.name}</span><span className="text-xs text-ink-faint">{t.appliesTo === "production" ? "por vino" : "por barrica"}{t.active ? "" : " · inactiva"}</span></div>
            {t.description && <p className="text-sm text-ink-soft">{t.description}</p>}
            <ul className="text-sm text-ink-soft">
              {t.items.map((i) => <li key={i.id} className={i.included ? "" : "text-ink-faint"}>· {i.concept.name}{i.quantity !== null ? ` × ${milliToDecimal(decimalToMilli(i.quantity.toString())).replace(".", ",")}` : ""}{i.installments > 1 ? ` · ${i.installments} cuotas` : ""}{i.estimated ? " · estimado" : ""}{i.included ? "" : " · opcional"}</li>)}
            </ul>
            <div className="flex gap-3 mt-auto pt-2">
              {t.active && s.perms.has("charge") && <QuickLink primary href={`/dashboard/finanzas/plantillas/aplicar?plantilla=${t.id}`}>Aplicar</QuickLink>}
              {s.perms.has("catalog") && <Link className="text-xs underline self-center" href={`/dashboard/finanzas/plantillas/${t.id}`}>Editar</Link>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
