// Initial pricing catalog, payment templates and payment methods for "Finanzas y cobranzas".
//
// Source: the winery's workbook «BT Nº - BARRICA GENERICA AMIGOS.xlsx» (last modified 2026-10-26),
// analysed in docs/finanzas-analisis-planilla.md. ONLY verified values from that workbook are used.
// Prices are "sin IVA", in USD, as in the workbook. No customer balances, charges or payments are
// created here — those are entered by staff from the application.
//
// Create-if-missing only: a concept, price, template or method that already exists is left exactly as
// staff last edited it. Safe to re-run.
//
//   npm run db:finance    (also runs as part of `npm run db:seed`)
import type { PrismaClient } from "../src/generated/prisma/client";

type Db = Pick<PrismaClient, "finConcept" | "finPrice" | "finTemplate" | "finPaymentMethod">;

export const WORKBOOK_NOTE = "Planilla «BT Nº - BARRICA GENERICA AMIGOS» (modificada el 26/10/2026). Precio sin IVA.";
export const WORKBOOK_DATE = "2026-10-26";

interface ConceptSeed {
  key: string;
  name: string;
  description: string;
  category: string;
  unit: string;
  attachTo: string;
  billingFrequency: string;
  billingTrigger: string;
  quantitySource: string;
  defaultQuantity: string;
  priceUsd: string; // as in the workbook
  customerVisible: boolean;
  internalNotes: string;
}

export const CONCEPTS: ConceptSeed[] = [
  {
    key: "barrel_purchase",
    name: "Barrica",
    description: "Compra de la barrica. Se cobra una sola vez: en los años siguientes la barrica se reutiliza.",
    category: "barrel",
    unit: "barrel",
    attachTo: "barrel",
    billingFrequency: "once",
    billingTrigger: "ownership_start",
    quantitySource: "fixed",
    defaultQuantity: "1",
    priceUsd: "1907.36",
    customerVisible: true,
    internalNotes: "Planilla, fila 6 (sin rótulo; RESUMEN la llama BARRICA). Año 1: 1 × 1.907,36. Años 2 y 3: «SE REUSA BARRICA».",
  },
  {
    key: "renovadores",
    name: "Renovadores",
    description: "Renovadores para la barrica.",
    category: "barrel",
    unit: "barrel",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "production_start",
    quantitySource: "fixed",
    defaultQuantity: "1",
    priceUsd: "160",
    customerVisible: true,
    internalNotes: "Planilla, hoja AÑO 4, fila 6: 1 × 160. Confirmado por la bodega como «Renovadores» (03/12/2026). Se cobra como máximo una vez por vino.",
  },
  {
    key: "wine_liter",
    name: "Vino",
    description: "Vino para llenar la barrica, por litro.",
    category: "wine",
    unit: "liter",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "production_start",
    quantitySource: "production_liters",
    defaultQuantity: "225",
    priceUsd: "2.5",
    customerVisible: true,
    internalNotes: "Planilla, fila 7 (sin rótulo; RESUMEN la llama VINO): 225 L × 2,50 cada año.",
  },
  {
    key: "maintenance",
    name: "Mantenimiento",
    description: "Mantenimiento mensual de la barrica.",
    category: "maintenance",
    unit: "month",
    attachTo: "barrel",
    billingFrequency: "monthly",
    billingTrigger: "periodic",
    quantitySource: "fixed",
    defaultQuantity: "12",
    priceUsd: "60",
    customerVisible: true,
    internalNotes: "Planilla, «Mantenimiento Mensual»: 12 × 60 = 720 por año.",
  },
  {
    key: "bottle",
    name: "Botella",
    description: "Botellas para el embotellado.",
    category: "bottling",
    unit: "bottle",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "bottling",
    quantitySource: "bottling_bottles",
    defaultQuantity: "300",
    priceUsd: "1.1",
    customerVisible: true,
    internalNotes: "Planilla: 300 × 1,10.",
  },
  {
    key: "cork",
    name: "Tapón",
    description: "Tapones para el embotellado.",
    category: "bottling",
    unit: "bottle",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "bottling",
    quantitySource: "bottling_bottles",
    defaultQuantity: "300",
    priceUsd: "0.4",
    customerVisible: true,
    internalNotes: "Planilla: 300 × 0,40.",
  },
  {
    key: "bottling_service",
    name: "Fraccionamiento",
    description: "Servicio de embotellado (fraccionamiento).",
    category: "bottling",
    unit: "bottle",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "bottling",
    quantitySource: "bottling_bottles",
    defaultQuantity: "300",
    priceUsd: "0.55",
    customerVisible: true,
    internalNotes: "Planilla: 300 × 0,55.",
  },
  {
    key: "wax_seal",
    name: "Lacre",
    description: "Lacre por botella (opcional).",
    category: "optional",
    unit: "bottle",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "bottling",
    quantitySource: "bottling_bottles",
    defaultQuantity: "300",
    priceUsd: "0.15",
    customerVisible: true,
    internalNotes: "Planilla: precio 0,15 sin cantidad cargada (opcional, en cero en la plantilla).",
  },
  {
    key: "labeling",
    name: "Etiquetado",
    description: "Etiquetado por botella (opcional).",
    category: "optional",
    unit: "bottle",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "bottling",
    quantitySource: "bottling_bottles",
    defaultQuantity: "300",
    priceUsd: "0.25",
    customerVisible: true,
    internalNotes: "Planilla: precio 0,25 sin cantidad cargada (opcional, en cero en la plantilla).",
  },
  {
    key: "other_supplies",
    name: "Otros insumos",
    description: "Otros insumos por botella (opcional).",
    category: "optional",
    unit: "bottle",
    attachTo: "production",
    billingFrequency: "per_production",
    billingTrigger: "bottling",
    quantitySource: "bottling_bottles",
    defaultQuantity: "300",
    priceUsd: "1.07",
    customerVisible: true,
    internalNotes: "Planilla: precio 1,07 sin cantidad cargada (opcional, en cero en la plantilla).",
  },
];

const BASE = ["wine_liter", "maintenance", "bottle", "cork", "bottling_service"];
const OPTIONAL = ["wax_seal", "labeling", "other_supplies"];

export const TEMPLATES: { name: string; description: string; keys: string[] }[] = [
  { name: "Año 1 — barrica nueva", description: "Planilla, hoja AÑO 1: barrica, vino, 12 meses de mantenimiento y embotellado de 300 botellas (USD 3.804,86 sin IVA). Lacre, etiquetado y otros insumos quedan sin marcar.", keys: ["barrel_purchase", ...BASE, ...OPTIONAL] },
  { name: "Años 2 y 3 — barrica reutilizada", description: "Planilla, hojas AÑO 2 y AÑO 3: la barrica se reutiliza (USD 1.897,50 sin IVA). Opcionales sin marcar.", keys: [...BASE, ...OPTIONAL] },
  { name: "Año 4 — con renovadores", description: "Planilla, hoja AÑO 4: renovadores + vino, mantenimiento y embotellado (USD 2.057,50 sin IVA). Opcionales sin marcar.", keys: ["renovadores", ...BASE, ...OPTIONAL] },
];

export const PAYMENT_METHODS = ["Transferencia bancaria", "Efectivo"];

function toMinor(v: string) {
  const [i, f = ""] = v.split(".");
  return BigInt(i) * BigInt(100) + BigInt((f + "00").slice(0, 2));
}

export async function seedFinanceCatalog(db: Db) {
  const summary = { concepts: 0, prices: 0, templates: 0, methods: 0 };
  const ids = new Map<string, string>();
  for (const [i, c] of CONCEPTS.entries()) {
    let row = await db.finConcept.findUnique({ where: { key: c.key } });
    if (!row) {
      const { priceUsd, ...data } = c;
      void priceUsd; // the price is stored as a FinPrice version below, not on the concept
      row = await db.finConcept.create({ data: { ...data, sortOrder: (i + 1) * 10 } });
      summary.concepts++;
    }
    ids.set(c.key, row.id);
    if ((await db.finPrice.count({ where: { conceptId: row.id } })) === 0) {
      await db.finPrice.create({ data: { conceptId: row.id, version: 1, currency: "USD", unitPriceMinor: toMinor(c.priceUsd), effectiveFrom: new Date(`${WORKBOOK_DATE}T00:00:00Z`), note: WORKBOOK_NOTE } });
      summary.prices++;
    }
  }
  for (const t of TEMPLATES) {
    if (await db.finTemplate.findFirst({ where: { name: t.name } })) continue;
    await db.finTemplate.create({
      data: {
        name: t.name,
        description: t.description,
        appliesTo: "production",
        active: true,
        items: {
          create: t.keys.map((key, k) => ({
            conceptId: ids.get(key)!,
            sortOrder: k,
            quantity: null, // concept default / production data
            included: !OPTIONAL.includes(key),
            installments: 1,
            installmentIntervalMonths: 1,
            dueOffsetDays: null, // the workbook has no due dates: staff set them in the preview
            estimated: false,
          })),
        },
      },
    });
    summary.templates++;
  }
  for (const [i, name] of PAYMENT_METHODS.entries()) {
    if (await db.finPaymentMethod.findUnique({ where: { name } })) continue;
    await db.finPaymentMethod.create({ data: { name, sortOrder: (i + 1) * 10 } });
    summary.methods++;
  }
  return summary;
}

// Stand-alone run: `npm run db:finance`.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/finance-catalog.ts")) {
  (async () => {
    await import("dotenv/config");
    const { prisma } = await import("../src/lib/prisma");
    const s = await seedFinanceCatalog(prisma);
    console.log(`Finanzas: ${s.concepts} conceptos, ${s.prices} precios, ${s.templates} plantillas y ${s.methods} medios de pago nuevos.`);
    process.exit(0);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
