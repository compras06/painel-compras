import { isOlderThan48h } from "./format";
import { approvalCardTitle, type AlltrackItem, type Approval, type Doubt, type HistoryEvent, type PanelState, type PurchaseOrder, type Quote } from "./types";

export type ActionTone = "rose" | "amber" | null;

export type DeadlineItem = {
  id: string;
  kind: "aprovacao" | "entrega";
  title: string;
  detail: string;
  dateLabel: string;
  days: number;
  approvalId?: string;
  orderId?: string;
  quoteId?: string;
};

export type UrgentItem =
  | { kind: "approval"; id: string; approval: Approval }
  | { kind: "quote"; id: string; quote: Quote; deadline: string }
  | { kind: "order"; id: string; order: PurchaseOrder }
  | { kind: "doubt"; id: string; doubt: Doubt };

const DATE_IN_TEXT = /(\d{1,2}\/\d{1,2}(?:\/\d{4})?)/g;

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function parseBrDate(value: string, now = new Date()): Date | null {
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const full = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (full) {
    const date = new Date(Number(full[3]), Number(full[2]) - 1, Number(full[1]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const short = trimmed.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!short) return null;
  const date = new Date(now.getFullYear(), Number(short[2]) - 1, Number(short[1]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function daysUntil(date: Date, now = new Date()): number {
  const from = startOfDay(now).getTime();
  const to = startOfDay(date).getTime();
  return Math.round((to - from) / 86_400_000);
}

export function isWithinDays(date: Date, days: number, now = new Date()): boolean {
  return daysUntil(date, now) <= days;
}

export function pendingApprovals(state: PanelState): Approval[] {
  return state.approvals.filter((item) => item.status === "pendente");
}

export function staleDoubts(state: PanelState): Doubt[] {
  return state.doubts.filter((item) => item.status === "aberta" && isOlderThan48h(item.openedAt));
}

export function readyQuotes(state: PanelState): Quote[] {
  return state.quotes.filter((item) => item.readyForPc);
}

export function pendingOrders(state: PanelState): PurchaseOrder[] {
  return state.orders.filter((item) => item.status === "bloqueado" || item.status === "aguardando_emissao");
}

export function blockedOrders(state: PanelState): PurchaseOrder[] {
  return state.orders.filter((item) => item.status === "bloqueado");
}

export function alltrackNeedsAction(item: AlltrackItem): boolean {
  const supplier = item.supplier.trim().toLowerCase();
  if (!supplier || supplier === "-" || supplier === "não informado" || supplier === "nao informado" || supplier === "sem fornecedor") {
    return true;
  }
  const status = item.status.trim().toLowerCase();
  return (
    status.includes("sem proposta") ||
    status.includes("bloqueado") ||
    status.includes("aguardando aprovação") ||
    status.includes("aguardando aprovacao") ||
    status.includes("sem ação") ||
    status.includes("sem acao")
  );
}

export function alltrackActionItems(state: PanelState): AlltrackItem[] {
  return state.alltrack.filter(alltrackNeedsAction);
}

export function datesInText(text: string, now = new Date()): Date[] {
  const matches = text.match(DATE_IN_TEXT) ?? [];
  return matches.map((value) => parseBrDate(value, now)).filter((value): value is Date => value != null);
}

export function deadlineItems(state: PanelState, now = new Date()): DeadlineItem[] {
  const items: DeadlineItem[] = [];

  for (const approval of pendingApprovals(state)) {
    const date = parseBrDate(approval.deadline, now);
    if (!date || !isWithinDays(date, 7, now)) continue;
    items.push({
      id: `apr-${approval.id}`,
      kind: "aprovacao",
      title: approvalCardTitle(approval),
      detail: `${approval.id} · prazo da aprovação`,
      dateLabel: approval.deadline.includes("-") ? approval.deadline.slice(8, 10) + "/" + approval.deadline.slice(5, 7) + "/" + approval.deadline.slice(0, 4) : approval.deadline,
      days: daysUntil(date, now),
      approvalId: approval.id,
      quoteId: approval.quoteId ?? undefined,
    });
  }

  for (const item of state.alltrack) {
    const dates = datesInText(`${item.note} ${item.status}`, now).filter((date) => isWithinDays(date, 7, now));
    if (dates.length === 0) continue;
    const soonest = dates.reduce((best, date) => (daysUntil(date, now) < daysUntil(best, now) ? date : best));
    const relatedOrder = state.orders.find((order) => item.note.includes(order.pcNumber) || item.description.includes(order.pcNumber));
    items.push({
      id: `at-${item.id}`,
      kind: "entrega",
      title: item.description,
      detail: `${item.code} · ${item.company}`,
      dateLabel: soonest.toLocaleDateString("pt-BR"),
      days: daysUntil(soonest, now),
      orderId: relatedOrder?.id,
      quoteId: relatedOrder?.quoteId ?? undefined,
    });
  }

  return items.sort((a, b) => a.days - b.days);
}

export function quotesDueToday(state: PanelState, now = new Date()): { quote: Quote; deadline: string }[] {
  const due: { quote: Quote; deadline: string }[] = [];
  for (const quote of state.quotes) {
    const approval = state.approvals.find((item) => item.quoteId === quote.id && item.status === "pendente");
    const approvalDate = approval ? parseBrDate(approval.deadline, now) : null;
    if (approval && approvalDate && daysUntil(approvalDate, now) === 0) {
      due.push({ quote, deadline: approval.deadline });
      continue;
    }
    const validity = quote.comparisons
      .map((row) => (row.validity ? parseBrDate(row.validity, now) : null))
      .find((date) => date != null && daysUntil(date, now) === 0);
    if (validity) due.push({ quote, deadline: validity.toLocaleDateString("pt-BR") });
  }
  return due;
}

export function urgentQueue(state: PanelState, now = new Date()): UrgentItem[] {
  const items: UrgentItem[] = [];
  for (const approval of pendingApprovals(state)) {
    items.push({ kind: "approval", id: approval.id, approval });
  }
  for (const { quote, deadline } of quotesDueToday(state, now)) {
    items.push({ kind: "quote", id: quote.id, quote, deadline });
  }
  for (const doubt of staleDoubts(state)) {
    items.push({ kind: "doubt", id: doubt.id, doubt });
  }
  return items;
}

export function companySummary(state: PanelState, companyId: string) {
  const quotes = state.quotes.filter((quote) => quote.companyId === companyId).length;
  const orders = state.orders.filter((order) => order.companyId === companyId).length;
  const blocked = state.orders.filter((order) => order.companyId === companyId && order.status === "bloqueado").length;
  return { quotes, orders, blocked };
}

export function recentAutomaticActions(history: HistoryEvent[], limit = 5): HistoryEvent[] {
  const automatic = history.filter((event) => {
    const actor = event.actorName.toLowerCase();
    return actor.includes("rotina") || actor.includes("bia") || event.actorSub === "seed" || event.actorSub.startsWith("key:");
  });
  const source = automatic.length > 0 ? automatic : history;
  return source.slice(0, limit);
}

export function kpiTone(value: number, critical: boolean): ActionTone {
  if (value <= 0) return null;
  return critical ? "rose" : "amber";
}

export function deadlineLabel(days: number): string {
  if (days < 0) return `venceu há ${Math.abs(days)} d`;
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  return `em ${days} d`;
}
