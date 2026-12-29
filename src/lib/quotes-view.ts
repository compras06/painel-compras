import { formatBRL } from "./format";
import { isFastenerQuote } from "./fasteners";
import { displayText, type CompareGroup, type PanelState, type Quote, type QuoteProposal } from "./types";
import { hideInternalIds, humanWarning } from "./copy";

export type QuoteLane = "pedido" | "vencida" | "cadastro" | "aguardando" | "encerrada";

export const LANE_LABEL: Record<QuoteLane, string> = {
  pedido: "Orçado · aguardando pedido",
  vencida: "Proposta vencida ou outra pendência",
  cadastro: "Orçado · aguardando cadastro",
  aguardando: "Aguardando orçamento",
  encerrada: "Encerrada",
};

export function parseBrDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const text = value.trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
  return null;
}

export function formatDayMonth(date: Date): string {
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function parseMoneyReais(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/[R$\s.]/g, "").replace(",", ".")
    : trimmed.replace(/[R$\s]/g, "");
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return numeric;
}

export function formatReais(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function textBlob(quote: Quote): string {
  return `${quote.nextAction} ${quote.budgetSummary} ${quote.itemSummary}`;
}

function validityFromText(quote: Quote): Date | null {
  const match = textBlob(quote).match(/vencid[ao]\s+em\s+(\d{1,2}\/\d{1,2}\/\d{4})/i);
  return match ? parseBrDate(match[1]) : null;
}

export function quoteProposals(quote: Quote): QuoteProposal[] {
  if (quote.compareGroup?.proposals.length) return quote.compareGroup.proposals;
  return quote.comparisons.map((row) => ({
    supplier: row.supplier,
    quoteNumber: null,
    totalCents: (() => {
      const reais = parseMoneyReais(row.total);
      return reais == null ? null : Math.round(reais * 100);
    })(),
    proposalDate: null,
    validUntil: row.validity,
    validUntilEstimated: false,
    status: null,
  }));
}

export function quoteValidUntil(quote: Quote): Date | null {
  const stored = parseBrDate(quote.validUntil);
  if (stored) return stored;
  if (quote.isFastener || isFastenerQuote(quote)) {
    const stamp = new Date(quote.releasedAt ?? quote.updatedAt);
    if (Number.isNaN(stamp.getTime())) return validityFromText(quote);
    return new Date(stamp.getTime() + 7 * 86_400_000);
  }
  const dates = quoteProposals(quote)
    .map((row) => parseBrDate(row.validUntil))
    .filter((date): date is Date => date != null);
  const fromText = validityFromText(quote);
  if (fromText) dates.push(fromText);
  if (dates.length === 0) return null;
  return dates.reduce((best, date) => (date.getTime() > best.getTime() ? date : best));
}

export function quoteExpired(quote: Quote, now: Date): boolean {
  if (quote.status === "vencida" || quote.expired) return true;
  if (/cota[cç][aã]o vencida|proposta vencida/i.test(textBlob(quote))) return true;
  const until = quoteValidUntil(quote);
  if (!until) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return until.getTime() < today.getTime();
}

export function pricedComparisons(quote: Quote) {
  return quote.comparisons.filter((row) => parseMoneyReais(row.total) != null);
}

export function pricedProposals(quote: Quote): QuoteProposal[] {
  return quoteProposals(quote).filter((row) => row.totalCents != null && row.totalCents > 0);
}

export function needsSupplierChoice(quote: Quote): boolean {
  if (pricedProposals(quote).length >= 2) return true;
  if (quoteProposals(quote).length >= 2 && pricedProposals(quote).length !== 1) return true;
  if (pricedComparisons(quote).length >= 2) return true;
  if (splitSuppliers(quote.supplier).length >= 2 && pricedComparisons(quote).length !== 1) return true;
  return /escolher (o )?fornecedor|falta escolher|qual fornecedor/i.test(textBlob(quote));
}

export function quoteLane(state: PanelState, quote: Quote, now: Date): QuoteLane {
  const decided = state.quoteDecisions?.some((item) => item.quoteId === quote.id);
  const ordered = state.orders.some((item) => item.quoteId === quote.id && item.status === "emitido");
  if (decided || ordered) return "encerrada";
  if (quoteExpired(quote, now)) return "vencida";
  if (quote.status === "aguardando") return "aguardando";
  const hasPrice = quote.totalCents > 0 || pricedProposals(quote).length > 0;
  if (!hasPrice || (quote.stage === "aguardando_orcamento" && pricedProposals(quote).length === 0 && quote.totalCents <= 0)) {
    return "aguardando";
  }
  if (quote.stage === "aguardando_cadastro" || /cadastro do fornecedor|falta cadastro|confirmar cnpj|cadastro pelo nome/i.test(textBlob(quote))) {
    return "cadastro";
  }
  return "pedido";
}

export function splitSuppliers(value: string): string[] {
  return value
    .split(/\s*;\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function shortSupplier(value: string): string {
  const first = splitSuppliers(value)[0] ?? value;
  const cleaned = first
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(COMERCIO|COMÉRCIO|INDUSTRIA|INDÚSTRIA|LTDA|EIRELI|ME|DE|DO|DA|DOS|DAS|DO BRASIL)\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || first;
}

export function humanItem(quote: Quote): string {
  let text = hideInternalIds(quote.itemSummary || quote.items[0]?.description || "Itens da cotação");
  text = text.replace(/\s{2,}/g, " ").trim();
  const project = displayText(quote.project);
  if (project && !text.includes(project)) text = `${text} · ${project}`;
  return text;
}

export function comparisonLine(quote: Quote): string | null {
  const proposals = quoteProposals(quote);
  if (proposals.length < 2) return null;
  return proposals
    .slice(0, 4)
    .map((row) => {
      const name = shortSupplier(row.supplier);
      if (row.totalCents != null && row.totalCents > 0) return `${name} ${formatBRL(row.totalCents)}`;
      if (row.status === "aguardando") return `${name} aguardando`;
      return name;
    })
    .join("  ×  ");
}

export function faltaLine(state: PanelState, quote: Quote, now: Date): string {
  const lane = quoteLane(state, quote, now);
  if (lane === "vencida") {
    const until = quoteValidUntil(quote);
    return until ? `Venceu em ${formatDayMonth(until)}. Recotar.` : "Proposta vencida. Recotar.";
  }
  if (needsSupplierChoice(quote)) return "Escolher o fornecedor.";
  const next = displayText(quote.nextAction);
  if (next && next.length <= 90 && !/csv|cnpj|0066|não informado/i.test(next)) {
    return next.endsWith(".") ? next : `${next}.`;
  }
  const warning = humanWarning(quote.budgetSummary) ?? humanWarning(quote.nextAction);
  if (warning) return warning.endsWith(".") ? warning : `${warning}.`;
  if (lane === "cadastro") return "Confirmar o cadastro antes do pedido.";
  if (lane === "aguardando") return "Aguardar ou cobrar o orçamento.";
  if (quote.readyForPc) return "Baixar o CSV do pedido e lançar no Protheus.";
  return "Revisar a proposta e decidir o próximo passo.";
}

export function quotesInLane(state: PanelState, lane: QuoteLane, now: Date): Quote[] {
  return state.quotes.filter((quote) => quoteLane(state, quote, now) === lane);
}

export function csvReadyQuotes(state: PanelState, now: Date): Quote[] {
  return state.quotes.filter((quote) => quoteLane(state, quote, now) === "pedido" && quote.readyForPc && !needsSupplierChoice(quote));
}

export function quoteValue(quote: Quote): string | null {
  if (quote.totalCents > 0) return formatBRL(quote.totalCents);
  const priced = pricedProposals(quote);
  if (priced.length === 1) return formatBRL(priced[0].totalCents);
  if (priced.length > 1) {
    const lowest = Math.min(...priced.map((row) => row.totalCents!));
    return formatBRL(lowest);
  }
  return null;
}

export function quotesNeedYou(state: PanelState, now: Date): Quote[] {
  return state.quotes.filter((quote) => {
    const lane = quoteLane(state, quote, now);
    return lane === "pedido" || lane === "vencida" || lane === "cadastro";
  });
}

export function stampFromState(state: PanelState, now: Date | null): Date {
  if (now) return now;
  if (state.sync.lastSyncAt) return new Date(state.sync.lastSyncAt);
  return new Date(2026, 11, 29);
}

export function supplierTitle(quote: Quote): string {
  const proposals = quoteProposals(quote);
  if (proposals.length >= 2) return proposals.map((row) => shortSupplier(row.supplier)).join(" × ");
  return splitSuppliers(quote.supplier).map(shortSupplier).join(" × ") || quote.supplier;
}

export type { CompareGroup };
