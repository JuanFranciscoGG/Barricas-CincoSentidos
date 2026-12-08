import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/finance/guard";
import { loadRequests } from "@/lib/finance/queries";
import { formatMoney } from "@/lib/finance/format";
import { ShareRequest } from "@/components/finance/RequestForm";
import { requestText } from "@/lib/finance/request-text";
import { CancelRequestButton } from "@/components/finance/Actions";
import { Date_, RequestBadge, SectionTitle } from "@/components/finance/ui";

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireFinance("view");
  const { id } = await params;
  const [r] = await loadRequests({ id });
  if (!r) notFound();
  const text = requestText({ ownerName: r.ownerName, items: r.items.map((i) => ({ label: i.label, detail: i.detail, amountMinor: i.requestedMinor })), currency: r.currency, totalMinor: r.amountMinor, deadline: r.deadline, instructions: r.instructions, message: r.message });
  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <div>
        <Link href={`/dashboard/finanzas/cuentas/${r.ownerId}`} className="text-sm text-ink-faint hover:text-brass-strong">← Cuenta de {r.ownerName}</Link>
        <h2 className="text-xl font-medium mt-1 flex items-center gap-3">Solicitud de {formatMoney(r.amountMinor, r.currency)} <RequestBadge state={r.state} /></h2>
        <p className="text-sm text-ink-soft">Plazo: <Date_ d={r.deadline} empty="sin plazo" /> · Pendiente hoy: {formatMoney(r.pendingMinor, r.currency)}</p>
      </div>
      <SectionTitle>Mensaje</SectionTitle>
      <pre className="whitespace-pre-wrap text-sm font-[inherit] bg-surface border border-line p-4">{text}</pre>
      {r.status !== "cancelled" && s.perms.has("request") && (
        <>
          <ShareRequest id={r.id} text={text} phone={r.ownerPhone} email={r.ownerEmail} draft={r.status === "draft"} />
          <p className="text-xs text-ink-faint">«Compartida» significa que se abrió un medio de envío desde acá; la app no confirma que el cliente la haya recibido.</p>
          <CancelRequestButton id={r.id} />
        </>
      )}
    </div>
  );
}
