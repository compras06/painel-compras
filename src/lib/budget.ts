import type { PanelState } from "./types";

export type BudgetImpact = {
  project: string;
  costCenter: string;
  targetCents: number | null;
  spentCents: number;
  pipelineCents: number;
  thisPurchaseCents: number;
  remainingCents: number | null;
  usedPct: number | null;
  over: boolean;
  alert: boolean;
};

function sameBucket(project: string, costCenter: string, itemProject: string | null, itemCc: string | null): boolean {
  const projectOk = !project || (itemProject ?? "") === project;
  const ccOk = !costCenter || (itemCc ?? "") === costCenter;
  return projectOk && ccOk;
}

export function targetFor(state: PanelState, project: string, costCenter: string): number | null {
  const budget = state.budgets.find((row) => row.project === project && (!costCenter || row.costCenter === costCenter));
  if (budget) return budget.targetCents;
  const fromTrack = state.alltrack
    .filter((item) => sameBucket(project, costCenter, item.project, item.costCenter))
    .reduce((sum, item) => sum + (item.targetCents ?? 0), 0);
  if (fromTrack > 0) return fromTrack;
  const fromQuotes = state.quotes
    .filter((quote) => sameBucket(project, costCenter, quote.project, quote.costCenter))
    .reduce((sum, quote) => sum + (quote.targetCents ?? 0), 0);
  return fromQuotes > 0 ? fromQuotes : null;
}

export function spentFor(state: PanelState, project: string, costCenter: string): number {
  return state.orders
    .filter((order) => order.status === "emitido" && sameBucket(project, costCenter, order.project, order.costCenter))
    .reduce((sum, order) => sum + order.totalCents, 0);
}

export function pipelineFor(
  state: PanelState,
  project: string,
  costCenter: string,
  exclude?: { quoteId?: string | null; approvalId?: string | null },
): number {
  const issuedQuotes = new Set(
    state.orders.filter((order) => order.status === "emitido" && order.quoteId).map((order) => order.quoteId),
  );
  const excludedQuoteIds = new Set(
    [exclude?.quoteId, state.approvals.find((approval) => approval.id === exclude?.approvalId)?.quoteId].filter(
      (value): value is string => Boolean(value),
    ),
  );
  const approvalSum = state.approvals
    .filter(
      (approval) =>
        approval.status === "pendente" &&
        approval.id !== exclude?.approvalId &&
        !(approval.quoteId && excludedQuoteIds.has(approval.quoteId)) &&
        sameBucket(project, costCenter, approval.project, approval.costCenter),
    )
    .reduce((sum, approval) => sum + approval.amountCents, 0);
  const quoteSum = state.quotes
    .filter(
      (quote) =>
        !excludedQuoteIds.has(quote.id) &&
        !issuedQuotes.has(quote.id) &&
        sameBucket(project, costCenter, quote.project, quote.costCenter) &&
        !state.approvals.some((approval) => approval.quoteId === quote.id && approval.status === "pendente"),
    )
    .reduce((sum, quote) => sum + quote.totalCents, 0);
  return approvalSum + quoteSum;
}

export function budgetImpact(
  state: PanelState,
  input: {
    project: string | null;
    costCenter: string | null;
    thisPurchaseCents: number;
    quoteId?: string | null;
    approvalId?: string | null;
  },
): BudgetImpact {
  const project = input.project?.trim() || "não informado";
  const costCenter = input.costCenter?.trim() || "";
  const targetCents = targetFor(state, project, costCenter);
  const spentCents = spentFor(state, project, costCenter);
  const linkedQuoteId =
    input.quoteId ?? state.approvals.find((approval) => approval.id === input.approvalId)?.quoteId ?? null;
  const alreadyIssued = Boolean(
    linkedQuoteId && state.orders.some((order) => order.quoteId === linkedQuoteId && order.status === "emitido"),
  );
  const pipelineCents = pipelineFor(state, project, costCenter, {
    quoteId: input.quoteId,
    approvalId: input.approvalId,
  });
  const thisPurchaseCents = alreadyIssued ? 0 : input.thisPurchaseCents;
  const committed = spentCents + pipelineCents + thisPurchaseCents;
  const remainingCents = targetCents == null ? null : targetCents - committed;
  const usedPct = targetCents && targetCents > 0 ? (committed / targetCents) * 100 : null;
  return {
    project,
    costCenter,
    targetCents,
    spentCents,
    pipelineCents,
    thisPurchaseCents,
    remainingCents,
    usedPct,
    over: remainingCents != null && remainingCents < 0,
    alert: usedPct != null && usedPct >= 85,
  };
}

export function projectBalances(state: PanelState): BudgetImpact[] {
  const keys = new Map<string, { project: string; costCenter: string }>();
  for (const budget of state.budgets) keys.set(`${budget.project}|${budget.costCenter}`, budget);
  for (const quote of state.quotes) keys.set(`${quote.project}|${quote.costCenter}`, { project: quote.project, costCenter: quote.costCenter });
  for (const order of state.orders) keys.set(`${order.project}|${order.costCenter}`, { project: order.project, costCenter: order.costCenter });
  for (const item of state.alltrack) {
    keys.set(`${item.project}|${item.costCenter ?? ""}`, { project: item.project, costCenter: item.costCenter ?? "" });
  }
  return [...keys.values()]
    .map((key) =>
      budgetImpact(state, {
        project: key.project,
        costCenter: key.costCenter,
        thisPurchaseCents: 0,
      }),
    )
    .filter((row) => row.targetCents != null)
    .sort((a, b) => (b.usedPct ?? 0) - (a.usedPct ?? 0));
}
