import { displayText, isBlankField } from "./types";

const INTERNAL_ID = /^(cot|pend|apr|doubt|his|act|pc|ord|at)[-_]/i;
const HASH_ID = /^[a-z]{2,8}-[a-f0-9]{6,}$/i;

export function isInternalId(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return INTERNAL_ID.test(trimmed) || HASH_ID.test(trimmed);
}

export function publicLabel(value: string | null | undefined, fallback = ""): string {
  const text = displayText(value);
  if (!text || isInternalId(text)) return fallback;
  return text;
}

export function hideInternalIds(text: string): string {
  return text
    .replace(/\b(?:cot|pend|apr|doubt|his|act)-[a-z0-9]+\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
}

export function looksTechnical(text: string): boolean {
  const value = text.toLowerCase();
  return (
    value.includes("cnpj") ||
    value.includes("cadastro pelo nome") ||
    value.includes("csv do pedido") ||
    value.includes("csv ainda") ||
    value.includes("sem confirmação") ||
    value.includes("sem confirmacao") ||
    /\b\d{6}\/\d{2}\b/.test(text)
  );
}

export function humanWarning(text: string | null | undefined): string | null {
  const value = displayText(text);
  if (!value) return null;
  if (/cnpj|cadastro pelo nome|sem confirmação|sem confirmacao/i.test(value)) {
    return "Confirmar CNPJ do fornecedor antes do CSV";
  }
  if (/csv do pedido ainda não|csv ainda não|qual fornecedor/i.test(value)) {
    return "Definir o fornecedor antes de gerar o CSV";
  }
  if (/cadastro vencido|falta cadastro do fornecedor/i.test(value)) {
    return "Cadastro do fornecedor precisa ser confirmado";
  }
  return null;
}

export function cleanHistoryDetail(text: string): string {
  let value = hideInternalIds(text);
  value = value
    .replace(/\(?\d{8,}@lid\)?/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
  if (/^\+?\s*comprador/i.test(value) || /^\*?\s*comprador/i.test(value) || /^\*?\s*fornecedor/i.test(value) || /grok ia/i.test(value) || /origem:\s*(rodada|varredura)/i.test(value)) {
    const item = value
      .replace(/\s*Origem:[\s\S]*$/i, "")
      .split("·")
      .map((part) => part.replace(/^\*?(Comprador|Fornecedor|Comentários):.*$/i, "").trim())
      .filter((part) => part && !/^\d{3,5}(~\d{3,5})?$/.test(part) && !/^[∅Ø]$/.test(part))
      .at(-1);
    const clean = item?.replace(/["“”]/g, "").replace(/\*+/g, " ").replace(/\s{2,}/g, " ").trim();
    return clean && clean.length >= 4 ? `Alltrack atualizado · ${clean}` : "Atualização automática do Alltrack";
  }
  if (/intercompany substituiu|varredura em aberto/i.test(value)) return "Rotina interna de pedidos";
  value = value
    .replace(/PDF\s+\S+/gi, "")
    .replace(/\s*Origem:[\s\S]*$/i, "")
    .replace(/messageid\s*[:=]?\s*\S+/gi, "")
    .replace(/isDraft\.?/gi, "")
    .replace(/\b\d{6}\/\d{2}\b/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (/^registrado\s*·?\s*Protheus/i.test(value)) {
    const human = value.replace(/^registrado\s*·?\s*Protheus\s*·?\s*/i, "").replace(/,\s*$/, "").trim();
    return human || "Pedido registrado no Protheus";
  }
  if (/^sem envio\s*·?\s*Protheus/i.test(value)) return "Pedido sem envio ao fornecedor";
  if (/^ENVIADO com/i.test(value)) {
    const who = value.match(/·\s*([^·]+)$/)?.[1]?.trim();
    return who ? `Enviado · ${who}` : "Mensagem enviada";
  }
  return value || "Registro interno";
}

export function blankLabel(value: string | null | undefined, empty: string): string {
  return displayText(value) ?? empty;
}

export function humanSummary(text: string | null | undefined): string | null {
  const value = displayText(text);
  if (!value) return null;
  const warning = humanWarning(value);
  if (warning && looksTechnical(value)) return warning;
  const cleaned = hideInternalIds(value);
  if (!cleaned || isBlankField(cleaned) || isInternalId(cleaned)) return null;
  return cleaned;
}

export function relativeAndAbsolute(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    const br = iso.trim();
    return br || null;
  }
  const absolute = date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const diff = now - date.getTime();
  const days = Math.round(diff / 86_400_000);
  if (Math.abs(days) === 0) return `hoje · ${absolute}`;
  if (days === 1) return `ontem · ${absolute}`;
  if (days === -1) return `amanhã · ${absolute}`;
  if (days > 1) return `há ${days} dias · ${absolute}`;
  if (days < -1) return `em ${Math.abs(days)} dias · ${absolute}`;
  return absolute;
}

export function formatDay(value: string | null | undefined): string | null {
  const text = displayText(value);
  if (!text) return null;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  }
  return text;
}
