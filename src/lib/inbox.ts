import { isOlderThan48h } from "./format";
import { csvReadyQuotes, quotesInLane, quotesNeedYou } from "./quotes-view";
import { quoteWorkStatus } from "./quote-status";
import {
  approvalCardBody,
  approvalCardTitle,
  approvalPrimaryAction,
  displayText,
  type Approval,
  type Doubt,
  type PanelState,
  type PurchaseOrder,
  type Quote,
} from "./types";
import { humanSummary, publicLabel } from "./copy";

export type InboxKind = "aprovar" | "decidir" | "responder" | "acompanhar";

export type InboxItem = {
  id: string;
  kind: InboxKind;
  title: string;
  detail: string | null;
  meta: string | null;
  amountCents: number;
  late: boolean;
  sort: number;
  approval?: Approval;
  doubt?: Doubt;
  order?: PurchaseOrder;
  quoteId?: string;
};

export const INBOX_KIND_LABEL: Record<InboxKind, string> = {
  aprovar: "Aprovar",
  decidir: "Decidir",
  responder: "Responder",
  acompanhar: "Acompanhar",
};

function approvalKind(approval: Approval): InboxKind {
  if (approval.kind === "aprovacao" || (approval.kind == null && approval.amountCents > 0)) return "aprovar";
  if (approval.kind === "duvida") return "responder";
  if (approval.kind === "acompanhamento") return "acompanhar";
  return "decidir";
}

export function buildInbox(state: PanelState): InboxItem[] {
  const items: InboxItem[] = [];

  for (const approval of state.approvals.filter((item) => item.status === "pendente")) {
    const title = publicLabel(approvalCardTitle(approval), publicLabel(approval.supplier, "Pendência"));
    const body = humanSummary(approvalCardBody(approval, title) ?? approval.reason);
    items.push({
      id: `a:${approval.id}`,
      kind: approvalKind(approval),
      title,
      detail: body,
      meta: displayText(approval.deadline),
      amountCents: approval.amountCents,
      late: false,
      sort: approvalKind(approval) === "aprovar" ? 1 : 2,
      approval,
      quoteId: approval.quoteId ?? undefined,
    });
  }

  for (const doubt of state.doubts.filter((item) => item.status === "aberta")) {
    const late = isOlderThan48h(doubt.openedAt);
    items.push({
      id: `d:${doubt.id}`,
      kind: "responder",
      title: publicLabel(doubt.title, publicLabel(doubt.supplier, humanSummary(doubt.question) ?? "Dúvida aberta")),
      detail: doubt.title ? humanSummary(doubt.question) : null,
      meta: late ? "aberta há mais de 2 dias" : null,
      amountCents: 0,
      late,
      sort: late ? 0 : 3,
      doubt,
      quoteId: doubt.quoteId ?? undefined,
    });
  }

  for (const order of state.orders.filter((item) => item.status === "bloqueado")) {
    items.push({
      id: `o:${order.id}`,
      kind: "acompanhar",
      title: publicLabel(order.supplier, `PC ${order.pcNumber}`),
      detail: humanSummary(order.blockReason) ?? humanSummary(order.nextAction),
      meta: order.pcNumber,
      amountCents: order.totalCents,
      late: isOlderThan48h(order.updatedAt),
      sort: 1,
      order,
      quoteId: order.quoteId ?? undefined,
    });
  }

  return items.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title, "pt-BR"));
}

export function quotesToAct(state: PanelState, now: Date): Quote[] {
  return quotesNeedYou(state, now);
}

export function quotesToOrder(state: PanelState, now: Date): Quote[] {
  return quotesInLane(state, "pedido", now);
}

export function quotesWaiting(state: PanelState, now: Date): Quote[] {
  return quotesInLane(state, "aguardando", now);
}

export function quotesCsvReady(state: PanelState, now: Date): Quote[] {
  return csvReadyQuotes(state, now);
}

export function quotesClosed(state: PanelState, now: Date): Quote[] {
  return state.quotes.filter((quote) => {
    const status = quoteWorkStatus(state, quote, now.getTime()).status;
    return status === "pedido" || status === "resolvido" || status === "desconsiderado";
  });
}

export function blockedOrders(state: PanelState): PurchaseOrder[] {
  return state.orders.filter((order) => order.status === "bloqueado");
}

export function todayKpis(state: PanelState, now: Date) {
  const inbox = buildInbox(state);
  const quotes = quotesToOrder(state, now);
  const csvs = quotesCsvReady(state, now);
  const approvals = state.approvals.filter((item) => item.status === "pendente" && (item.kind === "aprovacao" || (item.kind == null && item.amountCents > 0)));
  const pending = state.doubts.filter((item) => item.status === "aberta");
  const blocked = blockedOrders(state);
  const waiting = quotesWaiting(state, now);
  return {
    inbox,
    quotes,
    csvs,
    approvals,
    pending,
    blocked,
    waiting,
    cards: [
      { id: "cotacoes" as const, label: "Cotações pra pedir", value: quotes.length, hint: quotes.length ? "Orçado · aguardando pedido" : "Nada para pedir agora" },
      { id: "csvs" as const, label: "CSVs prontos", value: csvs.length, hint: csvs.length ? "Baixar CSV do pedido" : "Nenhum CSV pronto" },
      { id: "aprovacoes" as const, label: "Aprovações", value: approvals.length, hint: approvals.length ? "Esperando sua decisão" : "Nada para aprovar" },
      { id: "pendencias" as const, label: "Pendências", value: pending.length, hint: pending.length ? "Dúvidas abertas" : "Nenhuma pendência" },
    ],
  };
}

export function approvalAction(approval: Approval) {
  return approvalPrimaryAction(approval);
}
