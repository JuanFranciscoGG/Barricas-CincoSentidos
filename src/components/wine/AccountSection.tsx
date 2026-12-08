"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { openAccount, reportPayment } from "@/lib/actions/account";
import { Sheet } from "@/components/wine/OwnerArea";
import { formatDate, formatMoney, STATUS_LABELS } from "@/lib/finance/format";
import type { AccountView, ChargeStatus, ChargeView, CurrencySummary, PaymentView, ReportOptions } from "@/lib/finance/types";

/**
 * "Información financiera" — a quiet band at the end of the barrel page that opens a private
 * sheet. Discretion by design:
 * - the page never contains amounts, statuses or badges: this band is identical
 *   for every barrel and every financial situation;
 * - nothing financial is loaded until the customer opens it AND re-enters the
 *   barrel PIN (verified on the server, see actions/account.ts);
 * - the data lives only in this component's state: closing the sheet, hiding
 *   the page (switching apps, locking the phone) or reloading discards it, so it
 *   always starts closed.
 */
type Phase = "pin" | "account";

const btnDark = { background: "var(--cs-ink)", color: "var(--cs-paper)", padding: "15px 20px", fontSize: 11, fontWeight: 500, letterSpacing: "0.18em" } as const;
const sectionHead = { marginTop: 44, paddingTop: 12, borderTop: "2px solid var(--cs-ink)" } as const;
const h3 = { margin: 0, fontSize: "clamp(34px,6vw,48px)", lineHeight: 1, letterSpacing: "-0.025em" } as const;

export function AccountSection({ token, demoScenarios = [] }: { token: string; demoScenarios?: { key: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("pin");
  const [account, setAccount] = useState<AccountView | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setPhase("pin");
    setAccount(null); // discard: reopening asks for the PIN and fetches again
  }, []);

  useEffect(() => {
    if (!open) return;
    const onHide = () => document.visibilityState === "hidden" && close();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [open, close]);

  return (
    <section id="cuenta" aria-label="Información financiera" style={{ background: "var(--cs-paper-2)", borderTop: "1px solid var(--cs-line-strong)", padding: "clamp(40px,6vw,64px) clamp(20px,5vw,56px)" }}>
      <div className="mx-auto flex flex-wrap items-end justify-between gap-x-10 gap-y-6" style={{ maxWidth: 640 }}>
        <div className="min-w-0" style={{ flex: "1 1 260px" }}>
          <div className="cs-eyebrow">INFORMACIÓN FINANCIERA · PRIVADO</div>
          <h2 className="font-normal" style={{ margin: "12px 0 0", fontSize: "clamp(28px,4.5vw,38px)", lineHeight: 1.05, letterSpacing: "-0.02em" }}>Información financiera</h2>
          <p style={{ margin: "10px 0 0", fontSize: 17, lineHeight: 1.55, color: "var(--cs-ink-soft)" }}>Consultá tus pagos, saldos y próximos vencimientos.</p>
        </div>
        <button onClick={() => setOpen(true)} className="cs-sans inline-flex items-center justify-between gap-4 active:scale-[.97]" style={{ border: "1px solid var(--cs-ink)", padding: "14px 18px", fontSize: 11, fontWeight: 500, letterSpacing: "0.18em", minWidth: 200 }}>
          CONSULTAR <span style={{ fontSize: 14 }}>→</span>
        </button>
      </div>

      {open && (
        <Sheet title="Información financiera" step={phase === "pin" ? "INFORMACIÓN FINANCIERA · ACCESO PRIVADO" : "INFORMACIÓN FINANCIERA · PRIVADO"} onClose={close} wide={phase === "account"}>
          {phase === "pin" || !account ? (
            <AccountPin
              token={token}
              demoScenarios={demoScenarios}
              onOpened={(a) => {
                setAccount(a);
                setPhase("account");
              }}
            />
          ) : (
            <AccountPanel account={account} token={token} onClose={close} />
          )}
        </Sheet>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

function AccountPin({ token, demoScenarios, onOpened }: { token: string; demoScenarios: { key: string; label: string }[]; onOpened: (a: AccountView) => void }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scenario, setScenario] = useState(demoScenarios[0]?.key ?? "");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || pin.length !== 6) return;
    setBusy(true);
    setError("");
    const res = await openAccount(token, pin, scenario || null).catch(() => ({ ok: false as const, error: "No pudimos cargar tu cuenta en este momento. Probá de nuevo en unos minutos." }));
    setPin("");
    setBusy(false);
    if (res.ok) return onOpened(res.account);
    if ("needsPin" in res && res.needsPin) {
      router.refresh(); // page session ended: the server renders the barrel PIN screen
      return;
    }
    setError("retryAfterSec" in res && res.retryAfterSec ? `${res.error} (${Math.max(1, Math.ceil(res.retryAfterSec / 60))} min)` : res.error);
    input.current?.focus();
  }

  return (
    <form onSubmit={submit}>
      <h3 className="font-normal" style={h3}>Información financiera</h3>
      <p style={{ margin: "14px 0 0", fontSize: 16, lineHeight: 1.55, color: "var(--cs-ink-soft)" }}>
        Tu información de pagos es privada. Para verla, ingresá otra vez el PIN de la barrica: así nadie más puede abrirla aunque tenga tu teléfono en la mano.
      </p>
      {demoScenarios.length > 0 && (
        <label className="block" style={{ marginTop: 24, padding: "12px 14px", border: "1px dashed var(--cs-wine)" }}>
          <span className="cs-eyebrow cs-eyebrow--wine">SOLO DESARROLLO · ESCENARIO FICTICIO</span>
          <select value={scenario} onChange={(e) => setScenario(e.target.value)} className="cs-sans" style={{ display: "block", width: "100%", marginTop: 8, padding: "8px 0", background: "transparent", border: 0, borderBottom: "1px solid var(--cs-line-strong)", fontSize: 14, color: "var(--cs-ink)" }}>
            {demoScenarios.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </label>
      )}
      <label className="block" style={{ marginTop: 28 }}>
        <span className="cs-eyebrow">PIN DE 6 NÚMEROS</span>
        <input
          ref={input}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          aria-label="PIN de la barrica"
          aria-invalid={Boolean(error)}
          style={{ display: "block", width: "100%", marginTop: 8, padding: "8px 0 10px", background: "transparent", border: 0, borderBottom: "2px solid var(--cs-ink)", borderRadius: 0, fontSize: 34, letterSpacing: "0.5em", color: "var(--cs-ink)" }}
        />
      </label>
      {error && <p role="alert" className="cs-sans" style={{ marginTop: 12, fontSize: 13, color: "var(--cs-wine)" }}>{error}</p>}
      <button type="submit" disabled={busy || pin.length !== 6} className="cs-sans inline-flex items-center justify-between gap-4 disabled:opacity-50 active:scale-[.97]" style={{ ...btnDark, marginTop: 28, minWidth: 220 }}>
        {busy ? "CONSULTANDO…" : "VER MI INFORMACIÓN"} <span style={{ fontSize: 14 }}>→</span>
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------

const STATUS_STYLE: Record<ChargeStatus, { color: string; dot: string }> = {
  pagado: { color: "#3e6b4e", dot: "#3e6b4e" },
  pendiente: { color: "var(--cs-ink-soft)", dot: "transparent" },
  parcial: { color: "#7a6438", dot: "var(--cs-brass)" },
  vencido: { color: "var(--cs-wine)", dot: "var(--cs-wine)" },
};

function StatusTag({ status }: { status: ChargeStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span className="cs-sans inline-flex items-center gap-1.5 flex-none" style={{ fontSize: 10.5, letterSpacing: "0.14em", color: s.color, textTransform: "uppercase" }}>
      <span className="rounded-full" style={{ width: 7, height: 7, background: s.dot, border: `1.5px solid ${s.color}` }} />
      {STATUS_LABELS[status]}
    </span>
  );
}

function chargeMeta(c: ChargeView, withDue = true) {
  return [c.periodLabel, c.productionLabel, withDue ? (c.dueDate ? `Vence el ${formatDate(c.dueDate)}` : "Sin fecha de vencimiento") : null].filter(Boolean).join(" · ");
}

function AccountPanel({ account, token, onClose }: { account: AccountView; token: string; onClose: () => void }) {
  return (
    <div>
      {account.state === "loaded" && account.demo && (
        <div role="note" className="cs-sans" style={{ marginBottom: 24, padding: "10px 14px", border: "1px dashed var(--cs-wine)", fontSize: 12, lineHeight: 1.5, color: "var(--cs-wine)" }}>
          DATOS FICTICIOS DE DEMOSTRACIÓN — no corresponden a ninguna cuenta real.
        </div>
      )}
      <h3 className="font-normal" style={h3}>Información financiera</h3>

      {account.state === "not_loaded" ? (
        <>
          <p style={{ margin: "18px 0 0", fontSize: 18, lineHeight: 1.55, color: "var(--cs-ink-soft)", maxWidth: "30em" }}>
            La información de tu cuenta estará disponible próximamente.
          </p>
          <p className="cs-sans" style={{ margin: "12px 0 0", fontSize: 13, lineHeight: 1.6, color: "var(--cs-ink-faint)" }}>
            Mientras tanto, cualquier consulta sobre pagos la podés hacer directamente con la bodega.
          </p>
        </>
      ) : (
        <LoadedAccount account={account} token={token} />
      )}

      <button onClick={onClose} className="cs-sans inline-flex items-center gap-3 active:scale-[.97]" style={{ ...btnDark, marginTop: 48 }}>
        CERRAR
      </button>
    </div>
  );
}

function LoadedAccount({ account, token }: { account: Extract<AccountView, { state: "loaded" }>; token: string }) {
  const allClear = account.charges.length > 0 && account.summary.every((s) => s.outstanding === 0);
  const undatedPending = account.charges.some((c) => c.outstanding > 0 && !c.dueDate);

  return (
    <>
      {account.asOf && (
        <p className="cs-sans" style={{ margin: "12px 0 0", fontSize: 12, color: "var(--cs-ink-faint)" }}>Información actualizada al {formatDate(account.asOf)}.</p>
      )}

      {/* A — Resumen */}
      <div style={sectionHead}>
        <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>RESUMEN DE CUENTA</div>
        {account.charges.length === 0 ? (
          <p style={{ margin: "14px 0 0", fontSize: 17, lineHeight: 1.55, color: "var(--cs-ink-soft)" }}>
            {/* Audit 2026-12 (UX-01): on a shared barrel the items exist but are individual, so "no items" was misleading. */}
            {account.withheldIndividualItems
              ? "Los conceptos de esta barrica son individuales de cada dueño, y por privacidad no se muestran con el PIN compartido. Consultalos directamente con la bodega."
              : "Todavía no hay conceptos registrados en tu cuenta."}
          </p>
        ) : (
          <>
            {allClear && (
              <p style={{ margin: "14px 0 0", fontSize: 20, lineHeight: 1.45 }}>
                <span style={{ color: "#3e6b4e" }}>✓</span> Tu cuenta está al día. No tenés saldos pendientes registrados.
              </p>
            )}
            {account.summary.map((s) => (
              <SummaryRow key={s.currency} s={s} showCurrency={account.summary.length > 1} />
            ))}
            {account.summary.length > 1 && (
              <p className="cs-sans" style={{ margin: "10px 0 0", fontSize: 11.5, lineHeight: 1.5, color: "var(--cs-ink-faint)" }}>
                Cada moneda se muestra por separado: los importes no se suman ni se convierten.
              </p>
            )}
          </>
        )}
      </div>

      {/* B — Próximos vencimientos */}
      <div style={sectionHead}>
        <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>PRÓXIMOS VENCIMIENTOS</div>
        {account.upcoming.length === 0 ? (
          <p style={{ margin: "14px 0 0", fontSize: 17, lineHeight: 1.55, color: "var(--cs-ink-soft)" }}>
            No tenés próximos vencimientos registrados.
            {undatedPending && " Hay saldos sin fecha de vencimiento: los ves en el detalle."}
          </p>
        ) : (
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none" }}>
            {account.upcoming.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-4" style={{ padding: "16px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
                <div className="min-w-0">
                  <div className="cs-sans" style={{ fontSize: 11, letterSpacing: "0.12em", color: c.status === "vencido" ? "var(--cs-wine)" : "var(--cs-ink-faint)", textTransform: "uppercase" }}>
                    {c.status === "vencido" ? `Venció el ${formatDate(c.dueDate, "short")}` : formatDate(c.dueDate, "short")}
                  </div>
                  <div style={{ marginTop: 4, fontSize: 21, lineHeight: 1.2 }}>{c.conceptLabel}</div>
                  {chargeMeta(c, false) && <div className="cs-sans" style={{ marginTop: 3, fontSize: 12.5, color: "var(--cs-ink-soft)" }}>{chargeMeta(c, false)}</div>}
                  {c.paid > 0 && (
                    <div className="cs-sans" style={{ marginTop: 3, fontSize: 12, color: "var(--cs-ink-faint)" }}>
                      De un total de {formatMoney(c.amount, c.currency)} ya abonaste {formatMoney(c.paid, c.currency)}
                    </div>
                  )}
                </div>
                <div className="flex-none text-right">
                  <div style={{ fontSize: 21, lineHeight: 1.2, whiteSpace: "nowrap" }}>{formatMoney(c.outstanding, c.currency)}</div>
                  <div style={{ marginTop: 6 }}><StatusTag status={c.status} /></div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* C — Detalle de conceptos */}
      {account.charges.length > 0 && (
        <div style={sectionHead}>
          <div className="flex justify-between items-baseline">
            <span className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>DETALLE DE CONCEPTOS</span>
            <span className="cs-eyebrow">{account.charges.length}</span>
          </div>
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none" }}>
            {account.charges.map((c) => (
              <ChargeRow key={c.id} c={c} />
            ))}
          </ul>
        </div>
      )}

      {/* D — Historial de pagos */}
      <div style={sectionHead}>
        <div className="flex justify-between items-baseline">
          <span className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>HISTORIAL DE PAGOS</span>
          {account.payments.length > 0 && <span className="cs-eyebrow">{account.payments.length}</span>}
        </div>
        {account.payments.length === 0 ? (
          <p style={{ margin: "14px 0 0", fontSize: 17, lineHeight: 1.55, color: "var(--cs-ink-soft)" }}>No hay pagos registrados.</p>
        ) : (
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none" }}>
            {account.payments.map((p) => (
              <PaymentRow key={p.id} p={p} />
            ))}
          </ul>
        )}
      </div>

      {/* E — Solicitudes de pago */}
      {account.requests.length > 0 && (
        <div style={sectionHead}>
          <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>SOLICITUDES DE PAGO</div>
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none" }}>
            {account.requests.map((r) => (
              <li key={r.id} style={{ padding: "14px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div style={{ fontSize: 18, lineHeight: 1.3 }}>{r.items.join(", ")}</div>
                    <div className="cs-sans" style={{ marginTop: 3, fontSize: 12.5, color: "var(--cs-ink-soft)" }}>{r.deadline ? `Plazo: ${formatDate(r.deadline)}` : "Sin plazo"}{r.pending < r.amount ? ` · solicitado ${formatMoney(r.amount, r.currency)}` : ""}</div>
                    {r.message && <div style={{ marginTop: 4, fontSize: 15, fontStyle: "italic", color: "var(--cs-ink-soft)" }}>{r.message}</div>}
                  </div>
                  <div className="flex-none" style={{ fontSize: 19, whiteSpace: "nowrap" }}>{formatMoney(r.pending, r.currency)}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* F — Gastos estimados */}
      {account.scheduled.length > 0 && (
        <div style={sectionHead}>
          <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>GASTOS FUTUROS ESTIMADOS</div>
          <p className="cs-sans" style={{ margin: "10px 0 0", fontSize: 12.5, lineHeight: 1.55, color: "var(--cs-ink-faint)" }}>Son estimaciones: todavía no son exigibles y no forman parte de tu saldo.</p>
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none" }}>
            {account.scheduled.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-4" style={{ padding: "14px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
                <div className="min-w-0">
                  <div style={{ fontSize: 18, lineHeight: 1.25 }}>{c.conceptLabel}</div>
                  <div className="cs-sans" style={{ marginTop: 3, fontSize: 12.5, color: "var(--cs-ink-soft)" }}>{[c.periodLabel, c.productionLabel, c.dueDate ? `Estimado para ${formatDate(c.dueDate)}` : null].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="flex-none" style={{ fontSize: 18, whiteSpace: "nowrap", color: "var(--cs-ink-soft)" }}>{formatMoney(c.amount, c.currency)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* G — Pagos informados en revisión */}
      {account.pendingReports.length > 0 && (
        <div style={sectionHead}>
          <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>PAGOS INFORMADOS · EN REVISIÓN</div>
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none" }}>
            {account.pendingReports.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-4" style={{ padding: "12px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
                <div className="cs-sans" style={{ fontSize: 13, color: "var(--cs-ink-soft)" }}>
                  {formatDate(r.date, "short") ?? "Sin fecha"} · {r.status === "needs_info" ? "La bodega necesita más información y se va a comunicar con vos" : "Pendiente de verificación por la bodega"}
                </div>
                <div className="flex-none" style={{ fontSize: 17, whiteSpace: "nowrap" }}>{formatMoney(r.amount, r.currency)}</div>
              </li>
            ))}
          </ul>
          <p className="cs-sans" style={{ margin: "10px 0 0", fontSize: 12, lineHeight: 1.55, color: "var(--cs-ink-faint)" }}>Un pago informado no cambia tu saldo hasta que la bodega lo confirma.</p>
        </div>
      )}

      {/* H — Cómo pagar */}
      {account.instructions && (
        <div style={sectionHead}>
          <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>CÓMO PAGAR</div>
          <p style={{ margin: "12px 0 0", fontSize: 16, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "var(--cs-ink-soft)" }}>{account.instructions}</p>
        </div>
      )}

      {account.report && <ReportPayment token={token} options={account.report} />}

      {account.withheldIndividualItems && (
        <p className="cs-sans" style={{ margin: "28px 0 0", padding: "12px 14px", background: "var(--cs-paper)", fontSize: 12.5, lineHeight: 1.6, color: "var(--cs-ink-soft)" }}>
          Por privacidad, con el PIN compartido de la barrica solo se muestran los conceptos de la barrica. Los conceptos individuales de cada dueño se consultan directamente con la bodega.
        </p>
      )}
    </>
  );
}

function SummaryRow({ s, showCurrency }: { s: CurrencySummary; showCurrency: boolean }) {
  const cells = [
    { label: "TOTAL ABONADO", value: formatMoney(s.paid, s.currency), tone: "var(--cs-ink)" },
    { label: "SALDO PENDIENTE", value: formatMoney(s.outstanding, s.currency), tone: "var(--cs-ink)" },
    ...(s.overdue > 0 ? [{ label: "IMPORTE VENCIDO", value: formatMoney(s.overdue, s.currency), tone: "var(--cs-wine)" }] : []),
  ];
  return (
    <div style={{ marginTop: 18 }}>
      {showCurrency && <div className="cs-sans" style={{ fontSize: 11, letterSpacing: "0.16em", color: "var(--cs-ink-faint)" }}>EN {s.currency}</div>}
      <div className="grid" style={{ marginTop: showCurrency ? 8 : 0, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,128px),1fr))", gap: "14px 20px" }}>
        {cells.map((c) => (
          <div key={c.label}>
            <div className="cs-sans" style={{ fontSize: 10, letterSpacing: "0.2em", color: c.tone === "var(--cs-wine)" ? "var(--cs-wine)" : "var(--cs-ink-faint)" }}>{c.label}</div>
            <div style={{ marginTop: 6, fontSize: "clamp(26px,4vw,32px)", lineHeight: 1.05, color: c.tone, whiteSpace: "nowrap" }}>{c.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChargeRow({ c }: { c: ChargeView }) {
  const fig = (label: string, value: number, strong = false) => (
    <div>
      <div className="cs-sans" style={{ fontSize: 9.5, letterSpacing: "0.18em", color: "var(--cs-ink-faint)" }}>{label}</div>
      <div className="cs-sans" style={{ marginTop: 3, fontSize: 13.5, color: strong ? "var(--cs-ink)" : "var(--cs-ink-soft)", fontWeight: strong ? 500 : 400, whiteSpace: "nowrap" }}>{formatMoney(value, c.currency)}</div>
    </div>
  );
  return (
    <li style={{ padding: "16px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div style={{ fontSize: 20, lineHeight: 1.25 }}>{c.conceptLabel}</div>
          <div className="cs-sans" style={{ marginTop: 3, fontSize: 12.5, color: "var(--cs-ink-soft)" }}>{chargeMeta(c)}</div>
          {c.description && <div style={{ marginTop: 4, fontSize: 15, fontStyle: "italic", color: "var(--cs-ink-soft)" }}>{c.description}</div>}
        </div>
        <StatusTag status={c.status} />
      </div>
      <div className="grid grid-cols-3 gap-3" style={{ marginTop: 10 }}>
        {fig("IMPORTE", c.amount)}
        {fig("ABONADO", c.paid)}
        {fig("PENDIENTE", c.outstanding, c.outstanding > 0)}
      </div>
    </li>
  );
}

function PaymentRow({ p }: { p: PaymentView }) {
  const meta = [p.method, p.reference].filter(Boolean).join(" · ");
  return (
    <li className="flex items-start justify-between gap-4" style={{ padding: "14px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
      <div className="min-w-0">
        <div className="cs-sans" style={{ fontSize: 11, letterSpacing: "0.12em", color: "var(--cs-ink-faint)", textTransform: "uppercase" }}>{formatDate(p.date, "short") ?? "Fecha no informada"}</div>
        {p.appliedTo.length > 0 && <div style={{ marginTop: 4, fontSize: 18, lineHeight: 1.25 }}>{p.appliedTo.join(", ")}</div>}
        {meta && <div className="cs-sans" style={{ marginTop: 3, fontSize: 12.5, color: "var(--cs-ink-soft)", overflowWrap: "anywhere" }}>{meta}</div>}
      </div>
      <div className="flex-none" style={{ fontSize: 19, whiteSpace: "nowrap" }}>{formatMoney(p.amount, p.currency)}</div>
    </li>
  );
}

// ---------------------------------------------------------------------------

const fieldStyle = { display: "block", width: "100%", marginTop: 6, padding: "8px 0", background: "transparent", border: 0, borderBottom: "1px solid var(--cs-line-strong)", borderRadius: 0, fontSize: 16, color: "var(--cs-ink)" } as const;

/** "Informar un pago": a notice for the winery, verified by staff before it counts. Not a receipt. */
function ReportPayment({ token, options }: { token: string; options: ReportOptions }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await reportPayment(token, options.grant, new FormData(e.currentTarget)).catch(() => ({ ok: false as const, error: "No pudimos registrar el aviso. Probá de nuevo en unos minutos." }));
    setBusy(false);
    if (res.ok) return setDone(true);
    if ("needsPin" in res && res.needsPin) router.refresh();
    setError(res.error);
  }

  return (
    <div style={sectionHead}>
      <div className="cs-eyebrow" style={{ color: "var(--cs-ink)" }}>INFORMAR UN PAGO</div>
      {done ? (
        <p style={{ margin: "14px 0 0", fontSize: 17, lineHeight: 1.55 }}>
          Recibimos tu aviso. La bodega lo va a verificar; hasta entonces tu saldo no cambia. Este aviso no es un comprobante ni una factura.
        </p>
      ) : !open ? (
        <>
          <p style={{ margin: "12px 0 0", fontSize: 16, lineHeight: 1.55, color: "var(--cs-ink-soft)" }}>¿Hiciste un pago? Avisale a la bodega y, si querés, adjuntá el comprobante.</p>
          <button onClick={() => setOpen(true)} className="cs-sans inline-flex items-center gap-4 active:scale-[.97]" style={{ marginTop: 16, border: "1px solid var(--cs-ink)", padding: "12px 16px", fontSize: 11, fontWeight: 500, letterSpacing: "0.18em" }}>
            INFORMAR UN PAGO <span style={{ fontSize: 14 }}>→</span>
          </button>
        </>
      ) : (
        <form onSubmit={submit} className="grid gap-5" style={{ marginTop: 16 }}>
          {options.reporters.length > 1 ? (
            <label className="block"><span className="cs-eyebrow">QUIÉN PAGÓ</span>
              <select name="ownerId" required defaultValue="" className="cs-sans" style={fieldStyle}><option value="" disabled>Elegí…</option>{options.reporters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
            </label>
          ) : (
            <input type="hidden" name="ownerId" value={options.reporters[0]?.id ?? ""} />
          )}
          <div className="grid grid-cols-2 gap-5">
            <label className="block"><span className="cs-eyebrow">FECHA</span><input type="date" name="date" required max={today} defaultValue={today} className="cs-sans" style={fieldStyle} /></label>
            <label className="block"><span className="cs-eyebrow">MONEDA</span><select name="currency" defaultValue={options.currencies[0]} className="cs-sans" style={fieldStyle}>{options.currencies.map((c) => <option key={c}>{c}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 gap-5">
            <label className="block"><span className="cs-eyebrow">IMPORTE</span><input name="amount" required inputMode="decimal" placeholder="0,00" className="cs-sans" style={fieldStyle} /></label>
            {options.methods.length > 0 && (
              <label className="block"><span className="cs-eyebrow">MEDIO</span><select name="methodId" defaultValue="" className="cs-sans" style={fieldStyle}><option value="">—</option>{options.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            )}
          </div>
          <label className="block"><span className="cs-eyebrow">REFERENCIA (OPCIONAL)</span><input name="reference" maxLength={200} placeholder="N.º de operación" className="cs-sans" style={fieldStyle} /></label>
          <label className="block"><span className="cs-eyebrow">MENSAJE (OPCIONAL)</span><textarea name="note" rows={2} maxLength={1000} className="cs-sans" style={fieldStyle} /></label>
          <label className="block"><span className="cs-eyebrow">COMPROBANTE (OPCIONAL · FOTO O PDF, HASTA 5 MB)</span><input type="file" name="proof" accept="image/jpeg,image/png,image/webp,application/pdf" className="cs-sans" style={{ ...fieldStyle, fontSize: 13 }} /></label>
          {error && <p role="alert" className="cs-sans" style={{ fontSize: 13, color: "var(--cs-wine)" }}>{error}</p>}
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={busy} className="cs-sans inline-flex items-center gap-4 disabled:opacity-50 active:scale-[.97]" style={btnDark}>{busy ? "ENVIANDO…" : "ENVIAR AVISO"}</button>
            <button type="button" onClick={() => setOpen(false)} className="cs-sans" style={{ fontSize: 12, textDecoration: "underline" }}>Cancelar</button>
          </div>
          <p className="cs-sans" style={{ fontSize: 12, lineHeight: 1.55, color: "var(--cs-ink-faint)" }}>El aviso queda pendiente hasta que la bodega lo verifica. No cambia tu saldo por sí solo.</p>
        </form>
      )}
    </div>
  );
}
