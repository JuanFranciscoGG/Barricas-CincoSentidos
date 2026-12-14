import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { formatDate, formatMoney } from "@/lib/finance/format";
import { OBLIGATION_STATE_LABELS, REQUEST_STATE_LABELS, type CurrencyTotals, type ObligationState, type RequestState } from "@/lib/finance/rules";

/** Amounts per currency, one per line — never added together. */
export function Money({ items, empty = "—", className = "" }: { items: { currency: string; amount: number }[]; empty?: string; className?: string }) {
  const shown = items.filter((i) => i.amount !== 0);
  if (!shown.length) return <span className={`text-ink-faint ${className}`}>{empty}</span>;
  return (
    <span className={`inline-flex flex-col tabular-nums ${className}`}>
      {shown.map((i) => (
        <span key={i.currency} className="whitespace-nowrap">{formatMoney(i.amount, i.currency)}</span>
      ))}
    </span>
  );
}

export const pick = (totals: CurrencyTotals[], field: keyof Omit<CurrencyTotals, "currency">) => totals.map((t) => ({ currency: t.currency, amount: t[field] }));

const STATE_TONE: Record<ObligationState, "neutral" | "brass" | "high" | "med" | "low"> = {
  scheduled: "brass",
  pending: "neutral",
  partial: "med",
  paid: "low",
  overdue: "high",
  cancelled: "neutral",
};

export function StateBadge({ state }: { state: ObligationState }) {
  return <Badge tone={STATE_TONE[state]}>{OBLIGATION_STATE_LABELS[state]}</Badge>;
}

const REQ_TONE: Record<RequestState, "neutral" | "brass" | "high" | "med" | "low"> = {
  draft: "neutral",
  issued: "brass",
  partially_fulfilled: "med",
  fulfilled: "low",
  expired: "high",
  cancelled: "neutral",
};
export function RequestBadge({ state }: { state: RequestState }) {
  return <Badge tone={REQ_TONE[state]}>{REQUEST_STATE_LABELS[state]}</Badge>;
}

const PAY_TONE: Record<string, "neutral" | "brass" | "high" | "med" | "low"> = { pending: "med", confirmed: "low", rejected: "neutral", duplicate: "neutral", reversed: "high" };
const PAY_LABEL: Record<string, string> = { pending: "A confirmar", confirmed: "Confirmado", rejected: "Rechazado", duplicate: "Ya registrado", reversed: "Revertido" };
export function PaymentBadge({ status }: { status: string }) {
  return <Badge tone={PAY_TONE[status] ?? "neutral"}>{PAY_LABEL[status] ?? status}</Badge>;
}

export function Kpi({ label, children, hint, href, tone }: { label: string; children: React.ReactNode; hint?: string; href?: string; tone?: "alert" }) {
  const body = (
    <div className={`border border-line bg-surface px-4 py-3 h-full ${href ? "hover:border-ink transition-colors" : ""}`}>
      <div className={`text-[0.62rem] uppercase tracking-[0.16em] font-[family-name:var(--font-archivo)] ${tone === "alert" ? "text-sev-high" : "text-ink-faint"}`}>{label}</div>
      <div className="mt-1.5 text-xl leading-tight">{children}</div>
      {hint && <div className="mt-1 text-xs text-ink-faint">{hint}</div>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

export function Date_({ d, empty = "—" }: { d: string | null; empty?: string }) {
  return <span className="whitespace-nowrap">{formatDate(d, "short") ?? empty}</span>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 border-b-2 border-ink pb-1.5">
      <h2 className="text-[0.7rem] uppercase tracking-[0.18em] font-[family-name:var(--font-archivo)]">{children}</h2>
      {action}
    </div>
  );
}

export function QuickLink({ href, children, primary = false }: { href: string; children: React.ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] font-[family-name:var(--font-archivo)] font-medium transition-colors ${primary ? "bg-deep text-deep-ink hover:bg-brass" : "border border-ink/40 text-ink hover:border-ink hover:bg-surface"}`}
    >
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-ink-faint px-1 py-4">{children}</p>;
}

export const th = "px-3 py-2.5 font-medium text-left text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint font-[family-name:var(--font-archivo)] whitespace-nowrap";
export const td = "px-3 py-2.5 align-top";
