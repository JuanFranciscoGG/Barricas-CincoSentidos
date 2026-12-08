import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentStaff } from "@/lib/auth-guard";
import { can } from "@/lib/finance/permissions";
import { parseFilters, filtersToQuery } from "@/lib/finance/filters";
import { buildFinanceReport } from "@/lib/finance/reports";

// Consolidated XLSX export. Staff session + "export" permission, re-checked against the database.
// Each download is audit-logged (filters only, no amounts). Never cached.
export async function GET(req: Request) {
  const session = await getSession();
  const user = await currentStaff(session);
  if (!user || !can(user.role, "export")) return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "no-store" } });

  const url = new URL(req.url);
  const sp = Object.fromEntries(url.searchParams.entries());
  const filters = parseFilters(sp);
  const scope = sp.alcance === "filtrado" ? "filtered" : "all";
  const { bytes, filename, rows } = await buildFinanceReport(filters, scope, user.name);
  await prisma.auditLog.create({ data: { actorType: "staff", actorId: user.id, actorName: user.name, action: "finance.export_downloaded", details: JSON.stringify({ scope, filters: filtersToQuery(filters), rows }) } });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
