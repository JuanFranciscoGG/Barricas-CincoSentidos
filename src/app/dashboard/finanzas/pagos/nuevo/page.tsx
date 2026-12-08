import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { PaymentForm } from "@/components/finance/PaymentForm";
import { SectionTitle } from "@/components/finance/ui";

export default async function NewPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireFinance("payment.register");
  const sp = await searchParams;
  const ctx = await loadEntryContext();
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>Registrar pago</SectionTitle>
      <p className="text-sm text-ink-soft max-w-3xl">
        Se sugiere imputar a los conceptos más antiguos en la misma moneda; podés cambiarlo. Un pago nunca se imputa por encima del saldo de un concepto: lo que sobra queda como saldo a favor, solo si lo marcás.
        Para imputar en otra moneda hay que indicar el tipo de cambio, su fecha y su fuente.
      </p>
      <PaymentForm ctx={ctx} today={todayInArgentina()} initialOwnerId={sp.owner} canConfirm={s.perms.has("payment.confirm")} />
    </div>
  );
}
