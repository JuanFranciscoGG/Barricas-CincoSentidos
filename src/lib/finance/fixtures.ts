/**
 * ⚠️ DATOS FICTICIOS DE DEMOSTRACIÓN — solo para desarrollo.
 *
 * Fictional ledgers used to build and validate the "Mi cuenta" panel before the
 * real data source (the winery's Excel workbook) exists. They are never written
 * to any database and are only reachable when FINANCE_SOURCE=demo AND
 * NODE_ENV !== "production" (see source.ts). Every view built from them is
 * flagged `demo: true` and the panel shows a "datos ficticios" banner.
 *
 * Amounts, concepts and dates are invented. They are NOT the winery's prices or
 * commercial conditions. Dates are relative to "today" so the scenarios keep
 * their meaning (upcoming / overdue) whenever they are opened.
 */
import type { ChargeRecord, IsoDate, Ledger, PaymentRecord } from "./types";

export const DEMO_SCENARIOS = [
  { key: "completa", label: "Cuenta completa (pagos, parcial, vencido, 2 monedas)" },
  { key: "al-dia", label: "Cuenta al día" },
  { key: "sin-vencimientos", label: "Saldo sin fecha de vencimiento" },
  { key: "compartida", label: "Barrica compartida con conceptos individuales" },
  { key: "sin-datos", label: "Sin información importada" },
] as const;
export type DemoScenario = (typeof DEMO_SCENARIOS)[number]["key"];

export function isDemoScenario(s: unknown): s is DemoScenario {
  return DEMO_SCENARIOS.some((d) => d.key === s);
}

export interface DemoContext {
  today: IsoDate;
  /** This barrel's productions, current first: real ids so the bottling charges link to real wines. */
  productionIds: string[];
}

function shift(today: IsoDate, days: number): IsoDate {
  const [y, m, d] = today.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

const B = { kind: "barrel" } as const;
const usd = (n: number) => Math.round(n * 100);
const ars = (n: number) => Math.round(n * 100);

function purchase(today: IsoDate): { charge: ChargeRecord; payments: PaymentRecord[] } {
  return {
    // One-time charge: tied to the barrel, never to a production, so it can never repeat per wine.
    charge: { id: "demo-compra", concept: { key: "compra-barrica", label: "Compra de barrica" }, description: "Pago único por la barrica", amount: usd(3500), currency: "USD", issueDate: shift(today, -420), dueDate: shift(today, -390), responsibility: B },
    payments: [
      { id: "demo-pago-1", date: shift(today, -415), amount: usd(2000), currency: "USD", method: "Transferencia", reference: "Recibo 0001-00000101", source: "demo", allocations: [{ chargeId: "demo-compra", amount: usd(2000) }], responsibility: B },
      { id: "demo-pago-2", date: shift(today, -392), amount: usd(1500), currency: "USD", method: "Efectivo", reference: "Recibo 0001-00000117", source: "demo", allocations: [{ chargeId: "demo-compra", amount: usd(1500) }], responsibility: B },
    ],
  };
}

export function demoLedger(scenario: DemoScenario, ctx: DemoContext): Ledger | null {
  const { today } = ctx;
  const [currentWine, previousWine] = ctx.productionIds;
  const p = purchase(today);

  switch (scenario) {
    case "sin-datos":
      return null;

    case "al-dia":
      return {
        asOf: today,
        charges: [p.charge, { id: "demo-mant-anterior", concept: { key: "mantenimiento", label: "Mantenimiento anual" }, period: { label: "Temporada anterior" }, amount: ars(450000), currency: "ARS", issueDate: shift(today, -60), dueDate: shift(today, -30), responsibility: B }],
        payments: [
          ...p.payments,
          { id: "demo-pago-mant", date: shift(today, -35), amount: ars(450000), currency: "ARS", method: "Transferencia", reference: "Recibo 0001-00000240", source: "demo", allocations: [{ chargeId: "demo-mant-anterior", amount: ars(450000) }], responsibility: B },
        ],
      };

    case "sin-vencimientos":
      return {
        asOf: today,
        charges: [p.charge, { id: "demo-traslado", concept: { key: "otros", label: "Traslado de botellas" }, description: "Fecha de pago a confirmar con la bodega", amount: ars(40000), currency: "ARS", dueDate: null, responsibility: B }],
        payments: p.payments,
      };

    case "compartida":
      return {
        asOf: today,
        charges: [
          p.charge,
          { id: "demo-mant-prox", concept: { key: "mantenimiento", label: "Mantenimiento anual" }, period: { label: "Próxima temporada" }, amount: ars(520000), currency: "ARS", issueDate: today, dueDate: shift(today, 45), responsibility: B },
          // Individual items of two FICTIONAL co-owners: withheld because the barrel PIN is shared.
          { id: "demo-emb-a", concept: { key: "embotellado", label: "Embotellado (parte individual)" }, amount: ars(190000), currency: "ARS", dueDate: shift(today, 30), productionId: currentWine ?? null, responsibility: { kind: "owners", ownerIds: ["demo-owner-a"] } },
          { id: "demo-emb-b", concept: { key: "embotellado", label: "Embotellado (parte individual)" }, amount: ars(190000), currency: "ARS", dueDate: shift(today, 30), productionId: currentWine ?? null, responsibility: { kind: "owners", ownerIds: ["demo-owner-b"] } },
        ],
        payments: [
          ...p.payments,
          { id: "demo-pago-a", date: shift(today, -3), amount: ars(190000), currency: "ARS", method: "Transferencia", reference: null, source: "demo", allocations: [{ chargeId: "demo-emb-a", amount: ars(190000) }], responsibility: { kind: "owners", ownerIds: ["demo-owner-a"] } },
        ],
      };

    case "completa":
    default: {
      const charges: ChargeRecord[] = [
        p.charge,
        { id: "demo-mant-prox", concept: { key: "mantenimiento", label: "Mantenimiento anual" }, period: { label: "Próxima temporada" }, description: "Guarda, controles y cuidado de la barrica", amount: ars(520000), currency: "ARS", issueDate: today, dueDate: shift(today, 45), responsibility: B },
        { id: "demo-emb-actual", concept: { key: "embotellado", label: "Embotellado" }, description: "Botellas, corchos y mano de obra", amount: ars(380000), currency: "ARS", issueDate: shift(today, -20), dueDate: shift(today, 90), productionId: currentWine ?? null, responsibility: B },
        { id: "demo-etiquetas", concept: { key: "servicios", label: "Etiquetas personalizadas" }, description: "Diseño e impresión", amount: ars(85000), currency: "ARS", issueDate: shift(today, -40), dueDate: shift(today, -10), responsibility: B },
        { id: "demo-traslado", concept: { key: "otros", label: "Traslado de botellas" }, description: "Fecha de pago a confirmar", amount: ars(40000), currency: "ARS", dueDate: null, responsibility: B },
      ];
      const payments: PaymentRecord[] = [
        ...p.payments,
        { id: "demo-pago-emb", date: shift(today, -15), amount: ars(150000), currency: "ARS", method: "Transferencia", reference: "Recibo 0001-00000255", source: "demo", allocations: [{ chargeId: "demo-emb-actual", amount: ars(150000) }], responsibility: B },
      ];
      if (previousWine) {
        // A second wine in the same barrel: its own bottling charge, purchase NOT repeated.
        charges.push({ id: "demo-emb-anterior", concept: { key: "embotellado", label: "Embotellado" }, amount: ars(300000), currency: "ARS", issueDate: shift(today, -300), dueDate: shift(today, -270), productionId: previousWine, responsibility: B });
        payments.push({ id: "demo-pago-emb-ant", date: shift(today, -275), amount: ars(300000), currency: "ARS", method: "Transferencia", reference: "Recibo 0001-00000160", source: "demo", allocations: [{ chargeId: "demo-emb-anterior", amount: ars(300000) }], responsibility: B });
      }
      return { asOf: today, charges, payments };
    }
  }
}
