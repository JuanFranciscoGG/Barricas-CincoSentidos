import { formatDate, formatMoney } from "./format";

/** Plain-text payment request (copied / sent by staff). Explicitly not an invoice. */
export function requestText(r: { ownerName: string; items: { label: string; detail: string; amountMinor: number }[]; currency: string; totalMinor: number; deadline: string | null; instructions: string | null; message: string | null }) {
  const lines = [
    `Hola ${r.ownerName.split(" ")[0]}:`,
    "",
    r.message?.trim() || "Te compartimos el detalle de los conceptos pendientes de tu barrica en Bodega Cinco Sentidos.",
    "",
    ...r.items.map((i) => `• ${i.label}${i.detail ? ` (${i.detail})` : ""}: ${formatMoney(i.amountMinor, r.currency)}`),
    "",
    `Total: ${formatMoney(r.totalMinor, r.currency)}${r.deadline ? ` · hasta el ${formatDate(r.deadline)}` : ""}`,
    ...(r.instructions?.trim() ? ["", r.instructions.trim()] : []),
    "",
    "Este mensaje no es una factura. Muchas gracias.",
    "Bodega Cinco Sentidos",
  ];
  return lines.join("\n");
}
