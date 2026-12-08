import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

/**
 * Short-lived signed permission to report a payment, handed out by openAccount right after the
 * step-up PIN check. Bound to the barrel and to the PIN session version (a PIN reset invalidates it).
 */
const TTL_MS = 30 * 60 * 1000;

function sign(payload: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET missing");
  return createHmac("sha256", `finance-report:${secret}`).update(payload).digest("base64url");
}

export function issueReportGrant(barrelId: string, sessionVersion: number, now = Date.now()): string {
  const payload = `${barrelId}.${sessionVersion}.${now + TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyReportGrant(grant: string, barrelId: string, sessionVersion: number, now = Date.now()): boolean {
  const parts = String(grant ?? "").split(".");
  if (parts.length !== 4) return false;
  const [b, v, exp, mac] = parts;
  if (b !== barrelId || Number(v) !== sessionVersion || !(Number(exp) > now)) return false;
  const expected = Buffer.from(sign(`${b}.${v}.${exp}`));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
