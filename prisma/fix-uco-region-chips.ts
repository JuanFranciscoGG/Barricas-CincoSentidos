// One-off: in Los Chacayes and Paraje Altamira, swaps the "Reconocimiento" fact chip (redundant next to
// "Reconocida por") for "Clima", like the other regions. Touches only that chip, and only while it still
// has the original text, so edits made by staff in Conocimiento are left alone. Safe to run twice.
//
//   npx tsx prisma/fix-uco-region-chips.ts
import "dotenv/config";
import { prisma } from "../src/lib/prisma";

const FIXES: { key: string; from: string; to: { label: string; value: string } }[] = [
  { key: "los-chacayes", from: "Indicación Geográfica propia, reconocida por el INV en 2017", to: { label: "Clima", value: "Fresco de altura, con gran amplitud térmica" } },
  { key: "paraje-altamira", from: "Indicación Geográfica propia, reconocida por el INV en 2013 (Res. C.44/2013)", to: { label: "Clima", value: "Fresco, con gran amplitud térmica" } },
];

async function main() {
  for (const f of FIXES) {
    const entry = await prisma.knowledgeEntry.findUnique({ where: { key: f.key }, select: { id: true, title: true, factChips: true } });
    if (!entry?.factChips) {
      console.log(`- ${f.key}: no existe, sin cambios`);
      continue;
    }
    const chips = JSON.parse(entry.factChips) as { label: string; value: string }[];
    const i = chips.findIndex((c) => c.label === "Reconocimiento" && c.value === f.from);
    if (i < 0) {
      console.log(`= ${entry.title}: ya corregida o editada a mano, sin cambios`);
      continue;
    }
    chips[i] = f.to;
    await prisma.knowledgeEntry.update({ where: { id: entry.id }, data: { factChips: JSON.stringify(chips) } });
    console.log(`✓ ${entry.title}: «Reconocimiento» → «${f.to.label}»`);
  }
  await prisma.$disconnect();
}
main();
