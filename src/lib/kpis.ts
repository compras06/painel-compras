import { isOlderThan48h } from "./format";
import { alltrackNeedsAction } from "./home";
import { approvalCardTitle, formatBlockReason, type HistoryEvent, type PanelState, type PurchaseOrder } from "./types";

export type DrillItem = {
  id: string;
  title: string;
  detail: string;
  quoteId?: string;
  approvalId?: string;
  orderId?: string;
};

export type KpiCard = {
  id: "saving" | "ciclo" | "otif" | "gasto" | "gargalos" | "automacao";
  label: string;
  value: string;
  hint: string;
  tone: "rose" | "amber" | null;
  rows: DrillItem[];
};

function daysBetween(from: string | null, to: string | null): number | null {
  if (!from || !to) return null;
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, (end - start) / 86_400_000);
}

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function pct(value: number): string {
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

export function buildKpis(state: PanelState): KpiCard[] {
  return [savingKpi(state), cycleKpi(state), otifKpi(state), spendKpi(state), bottleneckKpi(state), automationKpi(state)];
}

function savingKpi(state: PanelState): KpiCard {
  const rows: DrillItem[] = [];
  let target = 0;
  let purchased = 0;
  for (const item of state.alltrack) {
    if (item.targetCents == null || item.purchasedCents == null) continue;
    target += item.targetCents;
    purchased += item.purchasedCents;
    const delta = item.targetCents - item.purchasedCents;
    rows.push({
      id: item.id,
      title: `${item.project} · ${item.code}`,
      detail: `${money(item.purchasedCents)} comprado vs target ${money(item.targetCents)} · ${delta >= 0 ? "saving" : "desvio"} ${money(Math.abs(delta))}`,
    });
  }
  if (rows.length === 0) {
    for (const quote of state.quotes) {
      if (quote.targetCents == null || quote.totalCents <= 0) continue;
      target += quote.targetCents;
      purchased += quote.totalCents;
      const delta = quote.targetCents - quote.totalCents;
      rows.push({
        id: quote.id,
        title: `${quote.project} · ${quote.supplier}`,
        detail: `${money(quote.totalCents)} vs target ${money(quote.targetCents)} · ${delta >= 0 ? "saving" : "desvio"} ${money(Math.abs(delta))}`,
        quoteId: quote.id,
      });
    }
  }
  const saving = target - purchased;
  const savingPct = target > 0 ? (saving / target) * 100 : 0;
  return {
    id: "saving",
    label: "Saving / Variação vs. Target",
    value: rows.length ? `${money(saving)} · ${pct(savingPct)}` : "sem target",
    hint: "Comprado abaixo ou acima do Target/CBD, por projeto e no período.",
    tone: saving < 0 ? "rose" : saving > 0 ? "amber" : null,
    rows,
  };
}

function cycleKpi(state: PanelState): KpiCard {
  const rows: DrillItem[] = [];
  const samples: number[] = [];
  for (const item of state.alltrack) {
    const days = daysBetween(item.releasedAt, item.pcIssuedAt);
    if (days == null) continue;
    samples.push(days);
    rows.push({
      id: item.id,
      title: `${item.code} · ${item.project}`,
      detail: `${days.toFixed(1)} dias entre liberação no Alltrack e emissão do PC`,
    });
  }
  if (samples.length === 0) {
    for (const order of state.orders.filter((item) => item.status === "emitido")) {
      const quote = state.quotes.find((item) => item.id === order.quoteId);
      const days = daysBetween(order.releasedAt ?? quote?.releasedAt ?? quote?.updatedAt ?? null, order.issuedAt ?? order.updatedAt);
      if (days == null) continue;
      samples.push(days);
      rows.push({
        id: order.id,
        title: `${order.pcNumber} · ${order.project}`,
        detail: `${days.toFixed(1)} dias até a emissão`,
        orderId: order.id,
        quoteId: order.quoteId ?? undefined,
      });
    }
  }
  const avg = samples.length ? samples.reduce((sum, value) => sum + value, 0) / samples.length : 0;
  return {
    id: "ciclo",
    label: "Tempo de ciclo",
    value: samples.length ? `${avg.toFixed(1)} d` : "—",
    hint: "Média entre a liberação no Alltrack e a emissão do PC.",
    tone: avg > 7 ? "amber" : null,
    rows,
  };
}

function otifKpi(state: PanelState): KpiCard {
  const delivered = state.alltrack.filter((item) => item.deliveredAt && item.promisedAt);
  const fallback = delivered.length
    ? delivered
    : state.alltrack.filter((item) => item.promisedAt || /atras|trâns|transito|trânsito|coleta/i.test(`${item.status} ${item.note}`));
  const late = delivered.length
    ? delivered.filter((item) => new Date(item.deliveredAt!).getTime() > new Date(item.promisedAt!).getTime())
    : fallback.filter((item) => /atras/i.test(`${item.status} ${item.note}`));
  const sample = delivered.length ? delivered : fallback;
  const onTime = sample.length - late.length;
  const rate = sample.length ? (onTime / sample.length) * 100 : 0;
  const bySupplier = new Map<string, { total: number; late: number }>();
  for (const item of sample) {
    const current = bySupplier.get(item.supplier) ?? { total: 0, late: 0 };
    current.total += 1;
    const isLate = item.deliveredAt && item.promisedAt
      ? new Date(item.deliveredAt).getTime() > new Date(item.promisedAt).getTime()
      : /atras/i.test(`${item.status} ${item.note}`);
    if (isLate) current.late += 1;
    bySupplier.set(item.supplier, current);
  }
  const ranking = [...bySupplier.entries()]
    .map(([supplier, stats]) => ({ supplier, latePct: (stats.late / stats.total) * 100, ...stats }))
    .sort((a, b) => b.latePct - a.latePct);
  const rows: DrillItem[] = [
    ...late.map((item) => ({
      id: item.id,
      title: `${item.supplier} · ${item.code}`,
      detail: `Atrasado · prometido ${item.promisedAt} · entregue ${item.deliveredAt}`,
    })),
    ...ranking.slice(0, 5).map((row) => ({
      id: `rank-${row.supplier}`,
      title: row.supplier,
      detail: `${row.total - row.late}/${row.total} no prazo · ${pct(row.latePct)} atrasado`,
    })),
  ];
  return {
    id: "otif",
    label: "Pontualidade por fornecedor",
    value: sample.length ? pct(rate) : "—",
    hint: "Percentual entregue no prazo e ranking dos fornecedores mais críticos.",
    tone: rate < 90 && sample.length > 0 ? "rose" : null,
    rows,
  };
}

function spendKpi(state: PanelState): KpiCard {
  const issued = state.orders.filter((order) => order.status === "emitido" || order.status === "aguardando_emissao" || order.status === "bloqueado");
  const total = issued.reduce((sum, order) => sum + order.totalCents, 0);
  const byCompany = groupSum(issued, (order) => state.companies.find((company) => company.id === order.companyId)?.name ?? order.companyId);
  const byProject = groupSum(issued, (order) => `${order.costCenter} · ${order.project}`);
  const bySupplier = groupSum(issued, (order) => order.supplier).slice(0, 5);
  const rows: DrillItem[] = [
    ...byCompany.map((row) => ({ id: `emp-${row.key}`, title: row.key, detail: `Empresa · ${money(row.cents)}` })),
    ...byProject.map((row) => ({ id: `prj-${row.key}`, title: row.key, detail: `CC/projeto · ${money(row.cents)}` })),
    ...bySupplier.map((row) => ({ id: `for-${row.key}`, title: row.key, detail: `Fornecedor · ${money(row.cents)}` })),
  ];
  return {
    id: "gasto",
    label: "Gasto",
    value: money(total),
    hint: "Spend por empresa, CC/projeto e principais fornecedores.",
    tone: null,
    rows,
  };
}

function bottleneckKpi(state: PanelState): KpiCard {
  const blocked = state.orders.filter((order) => order.status === "bloqueado");
  const stalled = state.quotes.filter((quote) => quote.stage !== "orcado_aguardando_pc" && isOlderThan48h(quote.updatedAt));
  const doubts = state.doubts.filter((doubt) => doubt.status === "aberta" && isOlderThan48h(doubt.openedAt));
  const nf = state.alltrack.filter((item) => (item.invoiceStatus ?? item.note).toLowerCase().includes("diverg"));
  const missing = state.alltrack.filter(alltrackNeedsAction);
  const rows: DrillItem[] = [
    ...blocked.map((order) => ({
      id: order.id,
      title: order.pcNumber,
      detail: formatBlockReason(order.blockReason, order.updatedAt) ?? "PC bloqueado",
      orderId: order.id,
    })),
    ...stalled.map((quote) => ({
      id: quote.id,
      title: quote.id,
      detail: `Cotação parada · ${quote.supplier}`,
      quoteId: quote.id,
    })),
    ...doubts.map((doubt) => ({
      id: doubt.id,
      title: doubt.supplier,
      detail: doubt.question,
      quoteId: doubt.quoteId ?? undefined,
      orderId: doubt.orderId ?? undefined,
    })),
    ...nf.map((item) => ({ id: item.id, title: item.code, detail: `NF com divergência · ${item.invoiceStatus ?? item.note}` })),
    ...missing.map((item) => ({ id: `miss-${item.id}`, title: item.code, detail: `Alltrack sem fornecedor/ação · ${item.status}` })),
  ];
  return {
    id: "gargalos",
    label: "Gargalos do processo",
    value: String(rows.length),
    hint: "PCs bloqueados, cotações paradas, NFs divergentes e itens sem ação no Alltrack.",
    tone: rows.length > 0 ? "rose" : null,
    rows,
  };
}

function automationKpi(state: PanelState): KpiCard {
  const automatic = state.history.filter(isAutomatic);
  const approvals = state.approvals.filter((approval) => approval.status !== "pendente" || approval.decisionBy);
  const pending = state.approvals.filter((approval) => approval.status === "pendente");
  const decidedByOwner = state.history.filter((event) => event.action === "aprovado" || event.action === "recusado");
  const autoCount = automatic.length;
  const humanCount = Math.max(decidedByOwner.length, approvals.length);
  const total = autoCount + humanCount + pending.length;
  const rate = total ? (autoCount / total) * 100 : 0;
  const rows: DrillItem[] = [
    ...automatic.slice(0, 8).map((event) => ({
      id: event.id,
      title: event.entityId,
      detail: `Automático · ${event.detail}`,
    })),
    ...pending.map((approval) => ({
      id: approval.id,
      title: approvalCardTitle(approval),
      detail: "Precisou de aprovação",
      approvalId: approval.id,
    })),
  ];
  return {
    id: "automacao",
    label: "Taxa de automação da Bia",
    value: total ? pct(rate) : "—",
    hint: "Demandas resolvidas automaticamente versus as que pediram aprovação.",
    tone: pending.length > 0 ? "amber" : null,
    rows,
  };
}

function isAutomatic(event: HistoryEvent): boolean {
  const actor = event.actorName.toLowerCase();
  return actor.includes("rotina") || actor.includes("bia") || event.actorSub === "seed" || event.actorSub === "bia-sync";
}

function groupSum(orders: PurchaseOrder[], keyOf: (order: PurchaseOrder) => string) {
  const map = new Map<string, number>();
  for (const order of orders) map.set(keyOf(order), (map.get(keyOf(order)) ?? 0) + order.totalCents);
  return [...map.entries()].map(([key, cents]) => ({ key, cents })).sort((a, b) => b.cents - a.cents);
}
