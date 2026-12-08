import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { AUDIT_LABELS } from "@/lib/finance/labels";
import { SectionTitle, Empty, td, th } from "@/components/finance/ui";

const PAGE = 100;

/** Finance audit trail (who did what, when). Details never include PINs, tokens or proof files. */
export default async function FinanceAuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireFinance("audit");
  const sp = await searchParams;
  const page = Math.max(0, Number(sp.p) || 0);
  const action = sp.accion && AUDIT_LABELS[sp.accion] ? sp.accion : undefined;
  const where = { action: action ?? { startsWith: "finance." }, ...(sp.cliente ? { targetType: "Owner", targetId: sp.cliente } : {}) };
  const [entries, total, owners] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: page * PAGE, take: PAGE }),
    prisma.auditLog.count({ where }),
    prisma.owner.findMany({ select: { id: true, name: true } }),
  ]);
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));
  const qs = (p: number) => new URLSearchParams({ ...(action ? { accion: action } : {}), ...(sp.cliente ? { cliente: sp.cliente } : {}), p: String(p) }).toString();

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle>Auditoría financiera</SectionTitle>
      <form className="flex flex-wrap gap-3 items-end text-sm">
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">Acción
          <select name="accion" defaultValue={action ?? ""} className="border border-line-strong bg-surface-2 px-2 py-1.5 text-sm normal-case tracking-normal"><option value="">Todas</option>{Object.entries(AUDIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">Cliente
          <select name="cliente" defaultValue={sp.cliente ?? ""} className="border border-line-strong bg-surface-2 px-2 py-1.5 text-sm normal-case tracking-normal"><option value="">Todos</option>{owners.sort((a, b) => a.name.localeCompare(b.name, "es")).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        </label>
        <button className="border border-ink/40 px-3 py-2 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Filtrar</button>
      </form>
      {entries.length === 0 ? <Empty>Sin registros.</Empty> : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full text-sm">
            <thead className="bg-surface-2"><tr><th className={th}>Fecha</th><th className={th}>Quién</th><th className={th}>Acción</th><th className={th}>Sobre</th><th className={th}>Detalle</th></tr></thead>
            <tbody className="divide-y divide-line">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{e.createdAt.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" })}</td>
                  <td className={td}>{e.actorName ?? (e.actorType === "owner" ? "Cliente" : e.actorType)}</td>
                  <td className={td}>{AUDIT_LABELS[e.action] ?? e.action}</td>
                  <td className={td}>{e.targetType === "Owner" && e.targetId ? <Link className="underline" href={`/dashboard/finanzas/cuentas/${e.targetId}`}>{ownerName.get(e.targetId) ?? "Cliente"}</Link> : e.targetType === "FinPayment" && e.targetId ? <Link className="underline" href={`/dashboard/finanzas/pagos/${e.targetId}`}>Pago</Link> : e.targetType ?? ""}</td>
                  <td className={`${td} text-xs text-ink-faint max-w-[420px] break-words`}>{summarize(e.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-4 text-xs">
        {page > 0 && <Link className="underline" href={`?${qs(page - 1)}`}>← Más recientes</Link>}
        {(page + 1) * PAGE < total && <Link className="underline" href={`?${qs(page + 1)}`}>Anteriores →</Link>}
        <span className="text-ink-faint">{total} registros</span>
      </div>
    </div>
  );
}

function summarize(details: string | null): string {
  if (!details) return "";
  try {
    const d = JSON.parse(details) as Record<string, unknown>;
    return Object.entries(d).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ").slice(0, 400);
  } catch {
    return details.slice(0, 400);
  }
}
