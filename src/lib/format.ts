export function formatBRL(cents: number | null | undefined): string {
  if (cents == null || cents === 0) return "";
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatPanelDate(value: string | null | undefined): string {
  if (!value) return "—";
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return trimmed;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("pt-BR");
}

export function hoursOpen(iso: string): number {
  return Math.max(0, (Date.now() - new Date(iso).getTime()) / 36e5);
}

export function isOlderThan48h(iso: string): boolean {
  return Date.now() - new Date(iso).getTime() > 48 * 36e5;
}

export function channelLabel(channel: string): string {
  return channel === "whatsapp" ? "WhatsApp" : "E-mail";
}

export function csvSafe(value: string): string {
  const trimmed = value.replace(/\r?\n/g, " ").trim();
  const guarded = /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[;"\n]/.test(guarded)) return `"${guarded.replace(/"/g, '""')}"`;
  return guarded;
}
