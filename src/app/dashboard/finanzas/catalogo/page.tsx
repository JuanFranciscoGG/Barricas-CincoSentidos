import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { getSetting, loadCatalog, loadOwnersWithSpecialPrices, productionLabel } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { formatDate, formatMoney } from "@/lib/finance/format";
import { milliToDecimal } from "@/lib/finance/money";
import { QuickLink, SectionTitle, td, th } from "@/components/finance/ui";
import { GeneralPricesTable } from "@/components/finance/PricingForms";
import { pricingConcepts } from "@/components/finance/pricing-helpers";
import { EndAgreementButton } from "@/components/finance/Actions";
import { AgreementForm, ConceptForm, EditConcept, InstructionsForm, PaymentMethodForm } from "@/components/finance/CatalogForms";
import { ATTACH_LABELS, CATEGORY_LABELS, FREQ_LABELS, QSOURCE_LABELS, UNIT_LABELS } from "@/components/finance/catalog-labels";

const pct = (bp: number) => `${String(bp / 100).replace(".", ",")} %`;

export default async function CatalogPage() {
  const s = await requireFinance("view");
  const edit = s.perms.has("catalog");
  const today = todayInArgentina();
  const [catalog, owners, barrels, methods, instructions, special] = await Promise.all([
    loadCatalog(today),
    prisma.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.barrel.findMany({ orderBy: { number: "asc" }, select: { id: true, number: true, productions: { orderBy: { createdAt: "desc" }, select: { id: true, name: true, variety: true, vintage: true } } } }),
    prisma.finPaymentMethod.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    getSetting("payment_instructions"),
    loadOwnersWithSpecialPrices(),
  ]);
  const barrelOpts = barrels.map((b) => ({ id: b.id, number: b.number, productions: b.productions.map((p) => ({ id: p.id, label: productionLabel(p)! })) }));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));
  const barrelName = new Map(barrels.map((b) => [b.id, b.number]));
  const prodName = new Map(barrels.flatMap((b) => b.productions.map((p) => [p.id, `${b.number} · ${productionLabel(p)}`] as const)));

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <SectionTitle action={<QuickLink href="/dashboard/finanzas/catalogo/especiales" primary>Precios especiales</QuickLink>}>Precios generales</SectionTitle>
        <p className="text-sm text-ink-soft max-w-3xl">
          Son los precios para todos los clientes. Cambiá los que quieras en la tabla y guardá todo junto: los cargos ya generados conservan
          el precio con el que se crearon. Para un cliente con precios distintos o descuentos, usá <strong>Precios especiales</strong>.
        </p>
        {edit ? (
          <GeneralPricesTable concepts={pricingConcepts(catalog)} today={today} />
        ) : (
          <table className="text-sm border border-line">
            <tbody>{pricingConcepts(catalog).map((c) => <tr key={c.id} className="border-t border-line"><td className={td}>{c.name}</td><td className={td}>por {c.unit.toLowerCase()}</td><td className={`${td} text-right tabular-nums`}>{c.currentMinor === null ? "Sin precio" : formatMoney(c.currentMinor, c.currency)}</td></tr>)}</tbody>
          </table>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Clientes con precios especiales</SectionTitle>
        {special.length === 0 ? (
          <p className="text-sm text-ink-faint">Ningún cliente tiene precios especiales: todos pagan los precios generales.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line border border-line">
            {special.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>{o.name}</span>
                <span className="text-xs text-ink-soft">{[o.generalBp ? `Descuento general ${pct(o.generalBp)}` : null, o.rules ? `${o.rules} concepto${o.rules === 1 ? "" : "s"} con precio propio` : null].filter(Boolean).join(" · ")}</span>
                <a href={`/dashboard/finanzas/catalogo/especiales?cliente=${o.id}`} className="text-xs text-brass-strong underline">{edit ? "Editar" : "Ver"}</a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="flex flex-col gap-3">
        <summary className="cursor-pointer text-[0.7rem] uppercase tracking-[0.14em] text-ink-soft">Opciones avanzadas: historial, precios por barrica o vino, configuración de cada concepto</summary>
      <ul className="flex flex-col gap-4 mt-3">
        {catalog.map((c) => (
          <li key={c.id} className={`border border-line ${c.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-3 px-4 py-3 bg-surface-2">
              <div>
                <span className="font-medium">{c.name}</span>
                {!c.active && <span className="ml-2 text-xs text-ink-faint">(inactivo)</span>}
                {!c.customerVisible && <span className="ml-2 text-xs text-sev-med">no visible para el cliente</span>}
                <span className="block text-xs text-ink-faint">{[CATEGORY_LABELS[c.category], `por ${UNIT_LABELS[c.unit]?.toLowerCase()}`, `se asocia a: ${ATTACH_LABELS[c.attachTo]?.toLowerCase()}`, FREQ_LABELS[c.billingFrequency], QSOURCE_LABELS[c.quantitySource], c.defaultQuantityMilli != null ? `cantidad por defecto ${milliToDecimal(c.defaultQuantityMilli).replace(".", ",")}` : null].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="text-right">
                <span className="tabular-nums font-medium">{c.current ? formatMoney(c.current.unitPriceMinor, c.current.currency) : "Sin precio vigente"}</span>
                {c.current && <span className="block text-xs text-ink-faint">v{c.current.version} · desde {formatDate(c.current.effectiveFrom, "short")}</span>}
              </div>
            </div>
            <div className="px-4 py-3 flex flex-col gap-3">
              {c.internalNotes && <p className="text-xs text-ink-faint">Nota interna: {c.internalNotes}</p>}
              {c.prices.length > 0 && (
                <details>
                  <summary className="text-xs cursor-pointer text-ink-soft">Historial de precios ({c.prices.length})</summary>
                  <table className="text-sm mt-2">
                    <thead><tr><th className={th}>Versión</th><th className={th}>Precio</th><th className={th}>Vigente desde</th><th className={th}>Nota</th></tr></thead>
                    <tbody>{c.prices.map((p) => <tr key={p.id}><td className={td}>v{p.version}{c.current?.id === p.id ? " · vigente" : p.effectiveFrom > today ? " · futura" : ""}</td><td className={`${td} tabular-nums`}>{formatMoney(p.unitPriceMinor, p.currency)}</td><td className={td}>{formatDate(p.effectiveFrom, "short")}</td><td className={`${td} text-xs text-ink-faint`}>{p.note}</td></tr>)}</tbody>
                  </table>
                </details>
              )}
              {c.agreements.some((a) => !a.allConcepts) && (
                <div className="text-sm">
                  <div className="text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint mb-1">Precios especiales vigentes</div>
                  <ul className="flex flex-col gap-1">
                    {c.agreements.filter((a) => !a.allConcepts).map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center gap-3">
                        <span>{a.scope === "owner" ? `Cliente ${ownerName.get(a.ownerId!) ?? ""}` : a.scope === "barrel" ? `Barrica ${barrelName.get(a.barrelId!) ?? ""}` : `Vino ${prodName.get(a.productionId!) ?? ""}`}</span>
                        <span className="tabular-nums">{a.discountBp != null ? `− ${pct(a.discountBp)}` : formatMoney(a.unitPriceMinor!, a.currency!)}</span>
                        {a.note && <span className="text-xs text-ink-faint">{a.note}</span>}
                        {edit && <EndAgreementButton id={a.id} />}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {edit && (
                <div className="flex flex-col gap-3 border-t border-line pt-3">
                                    <AgreementForm conceptId={c.id} currency={c.current?.currency ?? "USD"} owners={owners} barrels={barrelOpts} />
                  <EditConcept concept={c} today={today} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {edit && (
        <section className="flex flex-col gap-3 mt-6">
          <SectionTitle>Nuevo concepto</SectionTitle>
          <ConceptForm today={today} />
        </section>
      )}
      </details>
      <section className="flex flex-col gap-3">
        <SectionTitle>Medios de pago</SectionTitle>
        {edit ? (
          <div className="flex flex-col gap-2">
            {methods.map((m) => <PaymentMethodForm key={m.id} method={{ id: m.id, name: m.name, active: m.active, sortOrder: m.sortOrder }} />)}
            <PaymentMethodForm />
          </div>
        ) : (
          <ul className="text-sm">{methods.map((m) => <li key={m.id}>{m.name}{m.active ? "" : " (inactivo)"}</li>)}</ul>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <SectionTitle>Instrucciones de pago</SectionTitle>
        {edit ? <InstructionsForm value={instructions ?? ""} /> : <pre className="whitespace-pre-wrap text-sm font-[inherit]">{instructions ?? "Sin configurar."}</pre>}
      </section>
    </div>
  );
}
