import { isOlderThan48h } from "./format";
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
      meta: late ? "aberta há mais de 48 horas" : null,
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
      kind: "decidir",
      title: publicLabel(order.supplier, order.pcNumber),
      detail: humanSummary(order.blockReason) ?? humanSummary(order.nextAction),
      meta: order.pcNumber,
      amountCents: order.totalCents,
      late: true,
      sort: 0,
      order,
      quoteId: order.quoteId ?? undefined,
    });
  }

  return items.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title, "pt-BR"));
}

export function quotesToAct(state: PanelState): Quote[] {
  return state.quotes.filter((quote) => {
    const status = quoteWorkStatus(state, quote).status;
    return status === "vencido" || status === "pronto" || status === "recebido";
  });
}

export function quotesWaiting(state: PanelState): Quote[] {
  return state.quotes.filter((quote) => quoteWorkStatus(state, quote).status === "aguardando");
}

export function quotesClosed(state: PanelState): Quote[] {
  return state.quotes.filter((quote) => {
    const status = quoteWorkStatus(state, quote).status;
    return status === "pedido" || status === "resolvido" || status === "desconsiderado";
  });
}

export function blockedOrders(state: PanelState): PurchaseOrder[] {
  return state.orders.filter((order) => order.status === "bloqueado");
}

export function todayKpis(state: PanelState) {
  const inbox = buildInbox(state);
  const quotes = quotesToAct(state);
  const blocked = blockedOrders(state);
  const waiting = quotesWaiting(state);
  return {
    inbox,
    quotes,
    blocked,
    waiting,
    cards: [
      { id: "hoje" as const, label: "Para agir", value: inbox.length, hint: "Aprovações, dúvidas e PCs bloqueados" },
      { id: "cotacoes" as const, label: "Cotações para agir", value: quotes.length, hint: "Prontas, recebidas ou vencidas" },
      { id: "pedidos" as const, label: "PCs bloqueados", value: blocked.length, hint: "Pedidos que pedem decisão" },
      { id: "aguardando" as const, label: "Aguardando fornecedor", value: waiting.length, hint: "Cotações sem retorno" },
    ],
  };
}

export function approvalAction(approval: Approval) {
  return approvalPrimaryAction(approval);
}
