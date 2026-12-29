import type { PanelState } from "./types";

export type SearchHit = {
  kind: "cotacao" | "aprovacao" | "pedido" | "alltrack" | "duvida";
  id: string;
  title: string;
  subtitle: string;
  quoteId?: string;
  approvalId?: string;
  orderId?: string;
};

export function searchPanel(state: PanelState, raw: string): SearchHit[] {
  const q = raw.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];

  for (const quote of state.quotes) {
    const blob = [quote.id, quote.supplier, quote.project, quote.costCenter, quote.itemSummary, ...quote.items.map((item) => item.description)].join(" ").toLowerCase();
    if (blob.includes(q)) {
      hits.push({
        kind: "cotacao",
        id: quote.id,
        title: quote.supplier,
        subtitle: `${quote.costCenter} · ${quote.project}`,
        quoteId: quote.id,
      });
    }
  }

  for (const approval of state.approvals) {
    const blob = [approval.id, approval.supplier, approval.recipient, approval.project, approval.costCenter, approval.draftText, approval.reason].join(" ").toLowerCase();
    if (blob.includes(q)) {
      hits.push({
        kind: "aprovacao",
        id: approval.id,
        title: approval.title || (approval.supplier && approval.supplier !== "não informado" ? approval.supplier : approval.reason),
        subtitle: approval.reason,
        approvalId: approval.id,
        quoteId: approval.quoteId ?? undefined,
      });
    }
  }

  for (const order of state.orders) {
    const blob = [order.id, order.pcNumber, order.supplier, order.project, order.costCenter, order.itemSummary].join(" ").toLowerCase();
    if (blob.includes(q)) {
      hits.push({
        kind: "pedido",
        id: order.id,
        title: `${order.pcNumber} · ${order.supplier}`,
        subtitle: `${order.costCenter} · ${order.project}`,
        orderId: order.id,
        quoteId: order.quoteId ?? undefined,
      });
    }
  }

  for (const item of state.alltrack) {
    const blob = [item.code, item.description, item.company, item.project, item.supplier, item.note].join(" ").toLowerCase();
    if (blob.includes(q)) {
      hits.push({
        kind: "alltrack",
        id: item.id,
        title: `${item.code} · ${item.description}`,
        subtitle: `${item.company} · ${item.supplier}`,
      });
    }
  }

  for (const doubt of state.doubts) {
    const blob = [doubt.id, doubt.supplier, doubt.project, doubt.costCenter, doubt.question].join(" ").toLowerCase();
    if (blob.includes(q)) {
      hits.push({
        kind: "duvida",
        id: doubt.id,
        title: doubt.title || (doubt.supplier && doubt.supplier !== "não informado" ? doubt.supplier : doubt.question),
        subtitle: doubt.question,
        quoteId: doubt.quoteId ?? undefined,
        orderId: doubt.orderId ?? undefined,
      });
    }
  }

  return hits.slice(0, 12);
}

export function matchesQuery(haystack: string, raw: string): boolean {
  const q = raw.trim().toLowerCase();
  if (!q) return true;
  return haystack.toLowerCase().includes(q);
}
