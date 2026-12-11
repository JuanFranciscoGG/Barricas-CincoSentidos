// One-off: removes source-citing asides from customer-facing knowledge texts (Malbec, Ancellotta,
// medium toast): the winery speaks in its own voice. Replaces only the exact original wording, so
// texts staff already edited in Conocimiento are left alone. Safe to run twice.
//
//   npx tsx prisma/fix-knowledge-wording.ts
import "dotenv/config";
import { prisma } from "../src/lib/prisma";

const FIXES: [from: string, to: string][] = [
  ["en algún momento entre 1853 y 1868 (las fuentes no coinciden en la fecha exacta), traído", "a mediados del siglo XIX, traído"],
  ["real: según cifras oficiales del INV, en 2022", "real: en 2022"],
  ["un tueste medio es, según buena parte de la bibliografía del oficio, el punto", "un tueste medio es el punto"],
];

async function main() {
  const entries = await prisma.knowledgeEntry.findMany({ select: { id: true, title: true, teaser: true, narrative: true } });
  for (const e of entries) {
    let teaser = e.teaser;
    let narrative = e.narrative;
    for (const [from, to] of FIXES) {
      teaser = teaser?.replace(from, to) ?? null;
      narrative = narrative.replace(from, to);
    }
    if (teaser !== e.teaser || narrative !== e.narrative) {
      await prisma.knowledgeEntry.update({ where: { id: e.id }, data: { teaser, narrative } });
      console.log(`✓ ${e.title}`);
    }
  }
  console.log("listo");
  await prisma.$disconnect();
}
main();
