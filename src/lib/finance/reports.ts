/**
 * Consolidated XLSX report built from database records (never from the catalog or a spreadsheet).
 * Uses the same filters and the same derived figures as the admin screens, so totals reconcile.
 */
import { prisma } from "@/lib/prisma";
import { todayInArgentina } from "./compute";
import { FILTER_KEYS, hasFilters, matchesObligation, matchesPayment, obligationWhere, paymentWhere, type FinanceFilters } from "./filters";
import { loadCatalog, loadObligations, loadPayments, loadRequests, productionLabel, PAYMENT_STATUS_LABELS, PAYMENT_SOURCE_LABELS, type ObligationRow } from "./queries";
import { OBLIGATION_STATE_LABELS, PRICE_SOURCE_LABELS, REQUEST_STATE_LABELS, type PriceSource } from "./rules";
import { buildXlsx, type Cell, type Sheet } from "./xlsx";

const m = (minor: number) => Math.round(minor) / 100;

const FREQ: Record<string, string> = { once: "Única vez por barrica", monthly: "Mensual (por período)", per_production: "Una vez por vino", on_demand: "A pedido" };
const FILTER_LABELS: Record<string, string> = { cliente: "Cliente", barrica: "Barrica", produccion: "Vino", concepto: "Concepto", moneda: "Moneda", estado: "Estado", vtoDesde: "Vence desde", vtoHasta: "Vence hasta", cobroDesde: "Cobrado desde", cobroHasta: "Cobrado hasta", anio: "Año", vino: "Producción" };

export async function buildFinanceReport(f: FinanceFilters, scope: "filtered" | "all", actorName: string): Promise<{ bytes: Uint8Array; filename: string; rows: number }> {
  const filters: FinanceFilters = scope === "all" ? {} : f;
  const today = todayInArgentina();
  const [allObligations, paymentsRaw, requestsRaw, catalog, owners, barrels] = await Promise.all([
    loadObligations(obligationWhere(filters), today),
    loadPayments(paymentWhere(filters)),
    loadRequests(filters.cliente ? { ownerId: filters.cliente } : {}, today),
    loadCatalog(today),
    prisma.owner.findMany({ select: { id: true, name: true, email: true, assignments: { select: { barrel: { select: { number: true } }, endedAt: true } } } }),
    prisma.barrel.findMany({ select: { id: true, number: true, type: true, inventoryName: true, barrelModel: { select: { name: true } }, project: { select: { name: true, variety: true, vintage: true } }, ownerships: { where: { endedAt: null }, select: { owner: { select: { name: true } } } } } }),
  ]);
  const obligations = allObligations.filter((o) => matchesObligation(o, filters));
  const narrowsByObligation = Boolean(filters.barrica || filters.produccion || filters.concepto);
  const oblIds = narrowsByObligation ? new Set(allObligations.map((o) => o.id)) : null;
  const payments = paymentsRaw.filter((p) => matchesPayment(p, filters, oblIds));
  const requests = requestsRaw.filter((r) => (!filters.moneda || r.currency === filters.moneda) && (!oblIds || r.items.some((i) => oblIds.has(i.obligationId))));
  const ownerById = new Map(owners.map((o) => [o.id, o]));
  const barrelById = new Map(barrels.map((b) => [b.id, b]));

  // --- Información ---
  const info: Sheet = {
    name: "Información",
    columns: [{ header: "Dato", type: "text", width: 28 }, { header: "Valor", type: "text", width: 80 }],
    rows: [
      ["Reporte", "Finanzas y cobranzas — Bodega Cinco Sentidos"],
      ["Exportado el", new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })],
      ["Exportado por", actorName],
      ["Fecha de referencia (vencidos)", today],
      ["Alcance", scope === "all" || !hasFilters(filters) ? "Base completa autorizada" : "Datos filtrados"],
      ["Período", filters.anio ? `Año ${filters.anio}` : [filters.vtoDesde && `vencimientos desde ${filters.vtoDesde}`, filters.vtoHasta && `hasta ${filters.vtoHasta}`, filters.cobroDesde && `cobros desde ${filters.cobroDesde}`, filters.cobroHasta && `hasta ${filters.cobroHasta}`].filter(Boolean).join(", ") || "Todo el historial"],
      ...FILTER_KEYS.filter((k) => filters[k]).map((k) => [`Filtro: ${FILTER_LABELS[k]}`, describeFilter(k, filters[k]!, ownerById, barrelById, catalog)] as Cell[]),
      ["Monedas", "Cada importe tiene su moneda en una columna aparte. Los totales son por moneda: no se suman ni se convierten monedas distintas."],
      ["Importante", "Este archivo es un reporte interno. No es una factura ni un comprobante fiscal."],
    ],
  };

  // --- Resumen por cliente (one row per customer and currency) ---
  const byOwnerCur = new Map<string, { ownerId: string; currency: string; rows: ObligationRow[] }>();
  for (const o of obligations) {
    const k = `${o.ownerId}|${o.currency}`;
    const e = byOwnerCur.get(k) ?? { ownerId: o.ownerId, currency: o.currency, rows: [] };
    e.rows.push(o);
    byOwnerCur.set(k, e);
  }
  const creditByOwnerCur = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "confirmed") continue;
    const k = `${p.ownerId}|${p.currency}`;
    creditByOwnerCur.set(k, (creditByOwnerCur.get(k) ?? 0) + (p.kind === "refund" ? -p.amountMinor : p.unallocatedMinor));
  }
  for (const k of creditByOwnerCur.keys()) if (!byOwnerCur.has(k)) { const [ownerId, currency] = k.split("|"); byOwnerCur.set(k, { ownerId, currency, rows: [] }); }
  const customerRows: Cell[][] = [...byOwnerCur.values()]
    .sort((a, b) => (ownerById.get(a.ownerId)?.name ?? "").localeCompare(ownerById.get(b.ownerId)?.name ?? "", "es") || a.currency.localeCompare(b.currency))
    .map((e) => {
      const live = e.rows.filter((r) => r.state !== "cancelled" && r.state !== "scheduled");
      const next = live.filter((r) => r.outstanding > 0 && r.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
      const owner = ownerById.get(e.ownerId);
      return [
        e.ownerId,
        owner?.name ?? "—",
        owner?.assignments.map((a) => a.barrel.number + (a.endedAt ? " (anterior)" : "")).join(", ") ?? "",
        e.currency,
        m(live.reduce((s, r) => s + r.final, 0)),
        m(live.reduce((s, r) => s + Math.min(r.paid, r.final), 0)),
        m(live.reduce((s, r) => s + r.outstanding, 0)),
        m(live.filter((r) => r.state === "overdue").reduce((s, r) => s + r.outstanding, 0)),
        m(e.rows.filter((r) => r.state === "scheduled").reduce((s, r) => s + r.outstanding, 0)),
        m(Math.max(0, creditByOwnerCur.get(`${e.ownerId}|${e.currency}`) ?? 0)),
        next?.dueDate ?? null,
      ];
    });

  // --- Resumen por barrica ---
  const byBarrelCur = new Map<string, { barrelId: string | null; currency: string; rows: ObligationRow[] }>();
  for (const o of obligations) {
    const k = `${o.barrelId ?? ""}|${o.currency}`;
    const e = byBarrelCur.get(k) ?? { barrelId: o.barrelId, currency: o.currency, rows: [] };
    e.rows.push(o);
    byBarrelCur.set(k, e);
  }
  const barrelRows: Cell[][] = [...byBarrelCur.values()]
    .sort((a, b) => (a.barrelId ? barrelById.get(a.barrelId)?.number ?? "" : "~").localeCompare(b.barrelId ? barrelById.get(b.barrelId)?.number ?? "" : "~") || a.currency.localeCompare(b.currency))
    .map((e) => {
      const b = e.barrelId ? barrelById.get(e.barrelId) : null;
      const live = e.rows.filter((r) => r.state !== "cancelled" && r.state !== "scheduled");
      return [
        b?.number ?? "Sin barrica",
        b ? [b.barrelModel?.name, b.inventoryName, b.type].filter(Boolean).join(" · ") : "",
        b?.ownerships.map((o) => o.owner.name).join(", ") ?? "",
        b?.project ? productionLabel(b.project) : "",
        e.currency,
        m(live.filter((r) => !r.productionId).reduce((s, r) => s + r.final, 0)),
        m(live.filter((r) => r.productionId).reduce((s, r) => s + r.final, 0)),
        m(live.reduce((s, r) => s + Math.min(r.paid, r.final), 0)),
        m(live.reduce((s, r) => s + r.outstanding, 0)),
      ];
    });

  // --- Conceptos (every obligation in scope, with outstanding) ---
  const obligationRows: Cell[][] = obligations.map((o) => [
    o.ownerName,
    o.barrelNumber ?? "",
    o.productionLabel ?? "",
    o.label + (o.installmentCount > 1 ? ` (cuota ${o.installmentNo}/${o.installmentCount})` : ""),
    o.kind === "opening_balance" ? "Saldo inicial" : "Cargo",
    o.periodLabel ?? "",
    Number(o.quantity),
    m(o.unitPriceMinor),
    PRICE_SOURCE_LABELS[o.priceSource as PriceSource] ?? o.priceSource,
    o.issueDate,
    o.dueDate,
    m(o.originalMinor),
    m(o.discountMinor),
    m(o.adjustmentsMinor),
    m(o.final),
    m(o.paid),
    m(o.outstanding),
    o.currency,
    OBLIGATION_STATE_LABELS[o.state],
  ]);

  // --- Cobros ---
  const paymentRows: Cell[][] = payments.map((p) => [
    p.ownerName,
    p.date,
    p.kind === "refund" ? "Devolución" : "Pago",
    m(p.kind === "refund" ? -p.amountMinor : p.amountMinor),
    p.currency,
    p.methodLabel ?? "",
    p.reference ?? "",
    p.allocations.filter((a) => !a.reversed).map((a) => `${a.label}${a.barrelNumber ? ` (${a.barrelNumber})` : ""}: ${(a.amountMinor / 100).toFixed(2)} ${a.obligationCurrency}${a.fxRate ? ` [TC ${a.fxRate} ${a.fxDate} ${a.fxSource}]` : ""}`).join(" | "),
    m(p.unallocatedMinor),
    PAYMENT_STATUS_LABELS[p.status] ?? p.status,
    PAYMENT_SOURCE_LABELS[p.source] ?? p.source,
  ]);

  // --- Solicitudes ---
  const requestRows: Cell[][] = requests.map((r) => [r.ownerName, m(r.amountMinor), m(r.pendingMinor), r.currency, r.issuedAt?.slice(0, 10) ?? r.createdAt.slice(0, 10), r.deadline, REQUEST_STATE_LABELS[r.state]]);

  // --- Catálogo ---
  const catalogRows: Cell[][] = catalog.map((c) => [c.name, c.current ? m(c.current.unitPriceMinor) : null, c.current?.currency ?? "", UNIT[c.unit] ?? c.unit, FREQ[c.billingFrequency] ?? c.billingFrequency, c.current?.effectiveFrom ?? null, c.current ? `v${c.current.version}` : "", c.active ? "Activo" : "Inactivo"]);

  // --- Próximos cobros (confirmed and estimated, from today) ---
  const upcoming = obligations.filter((o) => o.outstanding > 0 && o.state !== "cancelled" && (o.state === "overdue" || (o.dueDate && o.dueDate >= today) || (o.state === "scheduled")));
  const upcomingRows: Cell[][] = upcoming
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
    .map((o) => [o.ownerName, o.label, m(o.outstanding), o.currency, o.dueDate, o.state === "scheduled" ? "Estimado (no confirmado)" : o.state === "overdue" ? "Vencido" : "Confirmado"]);

  const totalsByCurrency = (rows: Cell[][], currencyCol: number, sumCols: number[], labelCol = 0, width: number) => {
    const map = new Map<string, number[]>();
    for (const r of rows) {
      const cur = String(r[currencyCol] ?? "");
      const acc = map.get(cur) ?? sumCols.map(() => 0);
      sumCols.forEach((c, i) => (acc[i] += Math.round(Number(r[c] ?? 0) * 100)));
      map.set(cur, acc);
    }
    return [...map.entries()].map(([cur, acc]) => {
      const row: Cell[] = Array.from({ length: width }, () => null);
      row[labelCol] = `Total ${cur}`;
      row[currencyCol] = cur;
      sumCols.forEach((c, i) => (row[c] = acc[i] / 100));
      return row;
    });
  };

  const sheets: Sheet[] = [
    info,
    {
      name: "Resumen por cliente",
      columns: [{ header: "Id cliente", type: "text", width: 28 }, { header: "Cliente", type: "text", width: 28 }, { header: "Barricas", type: "text", width: 22 }, { header: "Moneda", type: "text", width: 9 }, { header: "Total cargos", type: "money" }, { header: "Pagos confirmados", type: "money" }, { header: "Saldo", type: "money" }, { header: "Vencido", type: "money" }, { header: "Estimado (no exigible)", type: "money" }, { header: "Saldo a favor", type: "money" }, { header: "Próximo vencimiento", type: "date", width: 14 }],
      rows: customerRows,
      totals: totalsByCurrency(customerRows, 3, [4, 5, 6, 7, 8, 9], 1, 11),
    },
    {
      name: "Resumen por barrica",
      columns: [{ header: "Barrica", type: "text" }, { header: "Modelo", type: "text", width: 26 }, { header: "Dueños", type: "text", width: 30 }, { header: "Vino actual", type: "text", width: 26 }, { header: "Moneda", type: "text", width: 9 }, { header: "Cargos de la barrica", type: "money" }, { header: "Cargos de vinos", type: "money" }, { header: "Pagado", type: "money" }, { header: "Saldo", type: "money" }],
      rows: barrelRows,
      totals: totalsByCurrency(barrelRows, 4, [5, 6, 7, 8], 0, 9),
    },
    {
      name: "Cargos",
      columns: [{ header: "Cliente", type: "text", width: 24 }, { header: "Barrica", type: "text" }, { header: "Vino", type: "text", width: 24 }, { header: "Concepto", type: "text", width: 28 }, { header: "Tipo", type: "text" }, { header: "Período", type: "text" }, { header: "Cantidad", type: "number" }, { header: "Precio unitario", type: "money" }, { header: "Origen del precio", type: "text", width: 24 }, { header: "Emisión", type: "date", width: 12 }, { header: "Vencimiento", type: "date", width: 12 }, { header: "Importe original", type: "money" }, { header: "Descuento", type: "money" }, { header: "Ajustes", type: "money" }, { header: "Importe final", type: "money" }, { header: "Pagado", type: "money" }, { header: "Saldo", type: "money" }, { header: "Moneda", type: "text", width: 9 }, { header: "Estado", type: "text" }],
      rows: obligationRows,
      totals: totalsByCurrency(obligationRows.filter((r) => r[18] !== OBLIGATION_STATE_LABELS.cancelled && r[18] !== OBLIGATION_STATE_LABELS.scheduled), 17, [14, 15, 16], 0, 19),
    },
    {
      name: "Cobros",
      columns: [{ header: "Cliente", type: "text", width: 24 }, { header: "Fecha", type: "date", width: 12 }, { header: "Tipo", type: "text" }, { header: "Importe", type: "money" }, { header: "Moneda", type: "text", width: 9 }, { header: "Medio", type: "text" }, { header: "Referencia", type: "text" }, { header: "Imputado a", type: "text", width: 60 }, { header: "Sin imputar", type: "money" }, { header: "Estado", type: "text" }, { header: "Origen", type: "text", width: 24 }],
      rows: paymentRows,
      totals: totalsByCurrency(paymentRows.filter((r) => r[9] === PAYMENT_STATUS_LABELS.confirmed), 4, [3, 8], 0, 11),
    },
    {
      name: "Solicitudes de pago",
      columns: [{ header: "Cliente", type: "text", width: 24 }, { header: "Solicitado", type: "money" }, { header: "Pendiente hoy", type: "money" }, { header: "Moneda", type: "text", width: 9 }, { header: "Emitida", type: "date", width: 12 }, { header: "Plazo", type: "date", width: 12 }, { header: "Estado", type: "text" }],
      rows: requestRows,
    },
    {
      name: "Catálogo de precios",
      columns: [{ header: "Concepto", type: "text", width: 24 }, { header: "Precio vigente", type: "money" }, { header: "Moneda", type: "text", width: 9 }, { header: "Unidad", type: "text" }, { header: "Frecuencia", type: "text", width: 22 }, { header: "Vigente desde", type: "date", width: 13 }, { header: "Versión", type: "text" }, { header: "Estado", type: "text" }],
      rows: catalogRows,
    },
    {
      name: "Próximos cobros",
      columns: [{ header: "Cliente", type: "text", width: 24 }, { header: "Concepto", type: "text", width: 28 }, { header: "Importe esperado", type: "money" }, { header: "Moneda", type: "text", width: 9 }, { header: "Vencimiento", type: "date", width: 12 }, { header: "Tipo", type: "text", width: 24 }],
      rows: upcomingRows,
    },
  ];

  const stamp = today.replace(/-/g, "");
  return { bytes: buildXlsx(sheets), filename: `finanzas-cinco-sentidos-${scope === "all" || !hasFilters(filters) ? "completo" : "filtrado"}-${stamp}.xlsx`, rows: obligationRows.length + paymentRows.length };
}

const UNIT: Record<string, string> = { barrel: "Barrica", liter: "Litro", month: "Mes", bottle: "Botella", unit: "Unidad" };

function describeFilter(k: string, v: string, owners: Map<string, { name: string }>, barrels: Map<string, { number: string }>, catalog: { id: string; name: string }[]) {
  if (k === "cliente") return owners.get(v)?.name ?? v;
  if (k === "barrica") return barrels.get(v)?.number ?? v;
  if (k === "concepto") return catalog.find((c) => c.id === v)?.name ?? v;
  if (k === "estado") return v === "abiertos" ? "Con saldo" : (OBLIGATION_STATE_LABELS as Record<string, string>)[v] ?? v;
  if (k === "vino") return v === "actual" ? "Vino actual" : "Vinos anteriores";
  return v;
}
