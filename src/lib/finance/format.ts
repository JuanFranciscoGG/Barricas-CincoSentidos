import type { ChargeStatus, CurrencyCode, IsoDate } from "./types";

/** "US$ 3.500" / "$ 520.000" — es-AR, cents only when they exist. Never converts currencies. */
export function formatMoney(minor: number, currency: CurrencyCode): string {
  const value = minor / 100;
  const cents = minor % 100 !== 0;
  try {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency,
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("es-AR")}`;
  }
}

/** "15 de marzo de 2027" from "2027-03-15", without time-zone shifts. */
export function formatDate(d: IsoDate | null, style: "long" | "short" = "long"): string | null {
  if (!d) return null;
  const [y, m, day] = d.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, day));
  return date.toLocaleDateString("es-AR", {
    timeZone: "UTC",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: "numeric",
  });
}

export const STATUS_LABELS: Record<ChargeStatus, string> = {
  pagado: "Pagado",
  pendiente: "Pendiente",
  parcial: "Pago parcial",
  vencido: "Vencido",
};
