import { requireFinance } from "@/lib/finance/guard";
import { FinanceNav } from "./FinanceNav";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const s = await requireFinance("view");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[0.62rem] uppercase tracking-[0.18em] text-ink-faint font-[family-name:var(--font-archivo)]">Administración · cuentas de clientes</div>
          <h1 className="text-2xl font-medium">Finanzas y cobranzas</h1>
        </div>
      </div>
      <FinanceNav perms={[...s.perms]} />
      {children}
    </div>
  );
}
