// Audit 2026-12, E2E check of AUTH-01, ONLY on the isolated "audit_e2e" schema.
//   npx tsx scripts/audit/rotate-demo-admin.ts rotate   -> replaces the demo admin's hash (old one saved locally)
//   npx tsx scripts/audit/rotate-demo-admin.ts restore  -> puts the saved hash back
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

process.env.DATABASE_URL = process.env.DIRECT_URL;
process.env.DATABASE_SCHEMA = "audit_e2e"; // never `public`
process.env.DATABASE_POOL_MAX = "1";
const SAVED = path.join(process.cwd(), "scripts", "audit", ".e2e-oldhash");
const EMAIL = "admin.demo@example.com";

async function main() {
  const { prisma } = await import("../../src/lib/prisma");
  const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
  if (process.argv[2] === "rotate") {
    writeFileSync(SAVED, user.passwordHash);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(randomBytes(16).toString("hex"), 10) } });
    console.log("rotated");
  } else {
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: readFileSync(SAVED, "utf8") } });
    console.log("restored");
  }
  await prisma.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
