// One-off: adds the Valle de Uco regions (Los Chacayes, Paraje Altamira,
// La Consulta) to an existing database WITHOUT touching any other knowledge
// entry — unlike `npm run db:seed`, which would overwrite edits staff made in
// the dashboard. An entry that already exists is left exactly as it is.
//
//   npx tsx prisma/add-uco-regions.ts
import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { UCO_REGIONS } from "./knowledge-uco-regions";

async function main() {
  const topic = await prisma.knowledgeTopic.findUnique({ where: { key: "region" } });
  if (!topic) throw new Error('No "region" knowledge topic. Run `npm run db:seed` first.');
  const author = await prisma.user.findFirst({ where: { role: "owner_admin" }, orderBy: { createdAt: "asc" } });
  const last = await prisma.knowledgeEntry.findFirst({ where: { topicId: topic.id }, orderBy: { sortOrder: "desc" } });
  let sortOrder = (last?.sortOrder ?? -1) + 1;

  for (const r of UCO_REGIONS) {
    const existing = await prisma.knowledgeEntry.findUnique({ where: { key: r.key } });
    if (existing) {
      console.log(`= ${r.title} ya existe, sin cambios`);
      continue;
    }
    await prisma.knowledgeEntry.create({
      data: {
        topicId: topic.id,
        key: r.key,
        title: r.title,
        locationLine: r.locationLine,
        elevationMeters: r.elevationMeters,
        teaser: r.teaser,
        factChips: JSON.stringify(r.factChips),
        narrative: r.narrative,
        sources: JSON.stringify(r.sources),
        status: "published",
        sortOrder: sortOrder++,
        authoredById: author?.id ?? null,
      },
    });
    console.log(`+ ${r.title} agregada (${r.elevationMeters} m)`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
