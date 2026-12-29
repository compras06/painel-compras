import { fastenerValidity } from "./fasteners";
import type { HistoryEvent, PanelState, Quote } from "./types";

export type QuoteWorkStatus = "aguardando" | "recebido" | "pronto" | "vencido" | "resolvido" | "desconsiderado" | "pedido";

export const QUOTE_STATUS_LABEL: Record<QuoteWorkStatus, string> = {
  aguardando: "Aguardando resposta",
  recebido: "Orçamento recebido",
  pronto: "Pronto para pedido",
  vencido: "Vencido",
  resolvido: "Resolvido",
  desconsiderado: "Desconsiderado",
  pedido: "Pedido emitido",
};

export function daysSince(iso: string, now = Date.now()): number {
  const stamp = new Date(iso).getTime();
  if (Number.isNaN(stamp)) return 0;
  return Math.max(0, Math.floor((now - stamp) / 86_400_000));
}

export function quoteDecision(history: HistoryEvent[], quoteId: string): { status: QuoteWorkStatus; ocNumber?: string } | null {
  const events = history.filter((event) => event.entityId === quoteId);
  for (const event of events) {
    if (event.action === "pedido_emitido") {
      const oc = event.detail.match(/OC\s+([A-Za-z0-9./-]+)/i)?.[1];
      return { status: "pedido", ocNumber: oc };
    }
    if (event.action === "cotacao_desconsiderada") return { status: "desconsiderado" };
    if (event.action === "cotacao_resolvida") return { status: "resolvido" };
  }
  return null;
}

export function quoteWorkStatus(state: PanelState, quote: Quote, now = Date.now()): { status: QuoteWorkStatus; label: string; ocNumber?: string } {
  const pending = state.quoteDecisions?.find((item) => item.quoteId === quote.id);
  if (pending) {
    const status = pending.type === "quote_ordered" ? "pedido" : pending.type === "quote_dismissed" ? "desconsiderado" : "resolvido";
    const label = status === "pedido" && pending.ocNumber ? `Pedido emitido · OC ${pending.ocNumber}` : QUOTE_STATUS_LABEL[status];
    return { status, label, ocNumber: pending.ocNumber ?? undefined };
  }
  const decision = quoteDecision(state.history, quote.id);
  if (decision) {
    const label = decision.status === "pedido" && decision.ocNumber ? `Pedido emitido · OC ${decision.ocNumber}` : QUOTE_STATUS_LABEL[decision.status];
    return { ...decision, label };
  }
  const order = state.orders.find((item) => item.quoteId === quote.id && item.status === "emitido");
  if (order) return { status: "pedido", label: `Pedido emitido · OC ${order.pcNumber}`, ocNumber: order.pcNumber };
  if (fastenerValidity(quote, now) === "vencida") return { status: "vencido", label: "Vencido · fixador passou de 7 dias" };
  if (quote.readyForPc) return { status: "pronto", label: "Pronto para pedido" };
  if (quote.stage === "orcado_aguardando_pc" || quote.stage === "aguardando_cadastro" || quote.totalCents > 0) {
    return {
      status: "recebido",
      label: quote.stage === "aguardando_cadastro" ? "Orçamento recebido · aguardando cadastro" : "Orçamento recebido",
    };
  }
  const days = daysSince(quote.doubtSince ?? quote.updatedAt, now);
  return { status: "aguardando", label: `Aguardando resposta desde ${days} ${days === 1 ? "dia" : "dias"}` };
}

export function quoteUrgency(state: PanelState, quote: Quote): number {
  const status = quoteWorkStatus(state, quote).status;
  if (status === "vencido") return 0;
  if (status === "pronto") return 1;
  if (status === "aguardando") return 2;
  if (status === "recebido") return 3;
  return 4;
}

export function companyTone(companyName: string): string {
  const name = companyName.toLowerCase();
  if (name.includes("allservice")) return "var(--allservice)";
  if (name.includes("robótica") || name.includes("robotica")) return "var(--robotica)";
  return "var(--muted)";
}

