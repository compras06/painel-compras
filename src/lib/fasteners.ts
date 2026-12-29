import type { Quote } from "./types";

const FASTENER_SUPPLIERS = ["pafer", "giropar", "fusopar"];

export function isFastenerQuote(quote: Quote): boolean {
  if (quote.isFastener) return true;
  const supplier = quote.supplier.toLowerCase();
  if (FASTENER_SUPPLIERS.some((name) => supplier.includes(name))) return true;
  const text = `${quote.itemSummary} ${quote.items.map((item) => item.description).join(" ")}`.toLowerCase();
  return text.includes("fixador") || text.includes("parafuso") || text.includes("porca") || text.includes("arruela");
}

export function fastenerValidity(quote: Quote, now = Date.now()): "valida" | "vencida" | null {
  if (!isFastenerQuote(quote)) return null;
  const stamp = new Date(quote.updatedAt).getTime();
  if (Number.isNaN(stamp)) return null;
  return now - stamp > 7 * 86_400_000 ? "vencida" : "valida";
}
