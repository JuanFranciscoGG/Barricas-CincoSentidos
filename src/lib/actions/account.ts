"use server";

import { prisma } from "@/lib/prisma";
import { resolveBarrelByToken } from "@/lib/productions";
import { getBarrelAccess } from "@/lib/owner-session";
import { audit, verifyBarrelPin } from "@/lib/owners/service";
import { computeAccountView, todayInArgentina } from "@/lib/finance/compute";
import { getFinanceSource } from "@/lib/finance/source";
import type { AccountView } from "@/lib/finance/types";
import { issueReportGrant, verifyReportGrant } from "@/lib/finance/report-grant";
import { reportPaymentFromCustomer, FinanceError, SUPPORTED_CURRENCIES } from "@/lib/finance/service";
import { isIsoDate, parseMoney } from "@/lib/finance/money";
import { getStore } from "@/lib/storage";
import { randomUUID } from "crypto";

/**
 * "Mi cuenta" — the ONLY way financial information leaves the server.
 *
 * Nothing financial is in the page payload, in props or in any public route:
 * the panel calls this action when the customer explicitly opens it, and the
 * result lives only in that component's state until it is closed.
 *
 * Authorization, every time (nothing is remembered between openings):
 *  1. A valid private session for THIS barrel (the page itself is PIN-gated).
 *  2. Step-up: the barrel PIN entered again now, through the same rate-limited
 *     verification (lockout counters shared with the page's PIN screen). An
 *     unlocked phone handed to a friend therefore does not open the account.
 *  3. The session version must still match (PIN reset / revocation cut it).
 * Individual owner items are filtered in compute.ts: the shared PIN does not
 * identify which co-owner is looking.
 */
export type OpenAccountResult =
  | { ok: true; account: AccountView }
  | { ok: false; error: string; retryAfterSec?: number; needsPin?: true };

const SESSION_GONE = { ok: false as const, error: "Tu sesión venció. Ingresá el PIN de la barrica de nuevo.", needsPin: true as const };

function productionLabel(p: { name: string; variety: string; vintage: number | null }) {
  const name = p.name?.trim();
  const wine = `${p.variety}${p.vintage ? ` ${p.vintage}` : ""}`;
  return name && name !== p.variety ? `${name} · ${wine}` : wine;
}

export async function openAccount(token: string, pin: string, demoScenario?: string | null): Promise<OpenAccountResult> {
  try {
    const barrel = await resolveBarrelByToken(String(token ?? ""));
    if (!barrel) return { ok: false, error: "PIN incorrecto." };

    const access = await getBarrelAccess(barrel.id, undefined, true);
    if (!access) return SESSION_GONE;

    const verified = await verifyBarrelPin(barrel.id, String(pin ?? ""));
    if (!verified.ok) return { ok: false, error: verified.message, retryAfterSec: verified.retryAfterSec };
    if (verified.sessionVersion !== access.sessionVersion) return SESSION_GONE;

    // Only this barrel's productions: a source can never label a wine of another barrel.
    const productions = await prisma.wineProject.findMany({
      where: { barrelId: barrel.id },
      select: { id: true, name: true, variety: true, vintage: true, startDate: true },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    });
    const ordered = [...productions.filter((p) => p.id === barrel.projectId), ...productions.filter((p) => p.id !== barrel.projectId)];

    const source = getFinanceSource();
    const today = todayInArgentina();
    const ledger = await source.getLedger({
      barrelId: barrel.id,
      barrelNumber: barrel.number,
      productionIds: ordered.map((p) => p.id),
      today,
      demoScenario: source.demo ? demoScenario : null,
    });
    const account = computeAccountView(ledger, {
      today,
      scope: { activeOwnerIds: access.assignments.map((a) => a.ownerId) },
      productionLabels: Object.fromEntries(ordered.map((p) => [p.id, productionLabel(p)])),
      demo: source.demo,
    });
    // Reporting a payment: only with the real source (never on demo data or before the module is live).
    if (source.id === "database" && account.state === "loaded") {
      const methods = await prisma.finPaymentMethod.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
      account.report = {
        grant: issueReportGrant(barrel.id, access.sessionVersion),
        reporters: access.assignments.map((a) => ({ id: a.ownerId, name: a.owner.name })),
        methods,
        currencies: [...SUPPORTED_CURRENCIES],
      };
    }

    // Traceability of who-opened-what (no amounts, no PIN).
    await audit({ type: "barrel", id: barrel.id }, "barrel.account_viewed", { type: "Barrel", id: barrel.id }, { source: source.id, state: account.state }).catch(() => {});

    return { ok: true, account };
  } catch (e) {
    console.error("openAccount failed", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: "No pudimos cargar tu cuenta en este momento. Probá de nuevo en unos minutos." };
  }
}

// ---------------------------------------------------------------------------
// "Informar un pago": the customer tells the winery about a payment. It stays
// PENDING until staff verify it — it never reduces the balance by itself.
// ---------------------------------------------------------------------------

export type ReportPaymentResult = { ok: true } | { ok: false; error: string; needsPin?: true };

const MAX_PROOF_BYTES = 5 * 1024 * 1024;

/** Detects the proof type from its bytes (the name and the declared type are not trusted). */
function proofType(b: Uint8Array): "jpg" | "png" | "webp" | "pdf" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  return null;
}
const PROOF_MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" } as const;

export async function reportPayment(token: string, grant: string, fd: FormData): Promise<ReportPaymentResult> {
  try {
    const barrel = await resolveBarrelByToken(String(token ?? ""));
    if (!barrel) return { ok: false, error: "No pudimos registrar el aviso." };
    const access = await getBarrelAccess(barrel.id, undefined, true);
    if (!access || !verifyReportGrant(grant, barrel.id, access.sessionVersion)) return { ok: false, error: "Por seguridad, cerrá y volvé a abrir tu información financiera.", needsPin: true };

    const ownerId = String(fd.get("ownerId") ?? "");
    if (!access.assignments.some((a) => a.ownerId === ownerId)) return { ok: false, error: "Elegí quién realizó el pago." };
    const date = String(fd.get("date") ?? "");
    if (!isIsoDate(date)) return { ok: false, error: "Indicá la fecha del pago." };
    const amountMinor = parseMoney(String(fd.get("amount") ?? ""));
    if (amountMinor === null || amountMinor <= 0) return { ok: false, error: "Indicá el importe pagado." };
    const currency = String(fd.get("currency") ?? "");
    if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) return { ok: false, error: "Moneda inválida." };

    let proofUrl: string | null = null;
    const file = fd.get("proof");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_PROOF_BYTES) return { ok: false, error: "El comprobante no puede superar 5 MB." };
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = proofType(bytes);
      if (!type) return { ok: false, error: "El comprobante debe ser una foto (JPG, PNG, WEBP) o un PDF." };
      // proof-* files are staff-only in /uploads (see that route).
      const name = `proof-${randomUUID()}.${type}`;
      await getStore().put(name, bytes, PROOF_MIME[type]);
      proofUrl = `/uploads/${name}`;
    }

    await reportPaymentFromCustomer(
      {
        barrelId: barrel.id,
        ownerId,
        date,
        amountMinor,
        currency,
        methodId: String(fd.get("methodId") ?? "") || null,
        reference: String(fd.get("reference") ?? ""),
        note: String(fd.get("note") ?? ""),
        proofUrl,
      },
      { type: "barrel", id: barrel.id, name: access.assignments.find((a) => a.ownerId === ownerId)?.owner.name ?? null }
    );
    return { ok: true };
  } catch (e) {
    if (e instanceof FinanceError) return { ok: false, error: e.message };
    console.error("reportPayment failed", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: "No pudimos registrar el aviso. Probá de nuevo en unos minutos." };
  }
}
