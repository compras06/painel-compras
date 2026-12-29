export type Scope = "production" | "preview";

export type QuoteStage = "orcado_aguardando_pc" | "aguardando_cadastro" | "aguardando_orcamento";

export type ApprovalStatus = "pendente" | "aprovado" | "recusado" | "resolvido";

export type ApprovalKind = "aprovacao" | "decisao" | "acompanhamento" | "duvida";

export type Channel = "whatsapp" | "email";

export type OrderStatus = "bloqueado" | "aguardando_emissao" | "emitido";

export type Company = {
  id: string;
  name: string;
  sortOrder: number;
};

export type QuoteItem = {
  id: string;
  quoteId: string;
  description: string;
  qty: number;
  unit: string;
  protheusCode: string | null;
  sb1Code: string | null;
  unitCents: number | null;
  totalCents: number | null;
  costCenter: string | null;
  account: string | null;
  deliveryDate: string | null;
  obsInterna: string | null;
  surplusPackaging: boolean;
};

export type QuoteComparison = {
  id: string;
  quoteId: string;
  supplier: string;
  total: string | null;
  freight: string | null;
  leadTime: string | null;
  payment: string | null;
  ipi: string | null;
  validity: string | null;
  brand: string | null;
};

export type QuoteProposal = {
  supplier: string;
  quoteNumber: string | null;
  totalCents: number | null;
  proposalDate: string | null;
  validUntil: string | null;
  validUntilEstimated: boolean;
  status: string | null;
};

export type CompareGroup = {
  id: string;
  proposals: QuoteProposal[];
};

export type Quote = {
  id: string;
  companyId: string;
  stage: QuoteStage;
  supplier: string;
  project: string;
  costCenter: string;
  itemSummary: string;
  totalCents: number;
  nextAction: string;
  readyForPc: boolean;
  doubtOpen: boolean;
  doubtSince: string | null;
  doubtText: string | null;
  budgetSummary: string;
  targetCents: number | null;
  releasedAt: string | null;
  supplierCode: string | null;
  store: string | null;
  paymentTerms: string | null;
  nature: string | null;
  updatedAt: string;
  validUntil: string | null;
  validUntilEstimated: boolean;
  status: string | null;
  compareGroup: CompareGroup | null;
  proposalDate: string | null;
  expired: boolean;
  isFastener: boolean;
  items: QuoteItem[];
  comparisons: QuoteComparison[];
};

export type Approval = {
  id: string;
  quoteId: string | null;
  channel: Channel;
  recipient: string;
  supplier: string;
  amountCents: number;
  deadline: string;
  reason: string;
  refuseConsequence: string;
  draftText: string;
  status: ApprovalStatus;
  decisionBy: string | null;
  decisionAt: string | null;
  finalText: string | null;
  companyId: string | null;
  project: string | null;
  costCenter: string | null;
  kind: ApprovalKind | null;
  actionLabel: string | null;
  title: string | null;
  updatedAt: string;
};

export type PurchaseOrder = {
  id: string;
  quoteId: string | null;
  pcNumber: string;
  companyId: string;
  supplier: string;
  project: string;
  costCenter: string;
  itemSummary: string;
  totalCents: number;
  status: OrderStatus;
  blockReason: string | null;
  nextAction: string;
  issuedAt: string | null;
  releasedAt: string | null;
  updatedAt: string;
};

export type AlltrackItem = {
  id: string;
  code: string;
  description: string;
  company: string;
  project: string;
  assembly: string;
  costCenter: string | null;
  supplier: string;
  status: string;
  note: string;
  targetCents: number | null;
  purchasedCents: number | null;
  releasedAt: string | null;
  promisedAt: string | null;
  deliveredAt: string | null;
  pcIssuedAt: string | null;
  invoiceStatus: string | null;
  closed: boolean;
  updatedAt: string;
};

export type ProjectBudget = {
  project: string;
  costCenter: string;
  targetCents: number;
};

export type Doubt = {
  id: string;
  quoteId: string | null;
  orderId: string | null;
  companyId: string | null;
  supplier: string;
  project: string;
  costCenter: string;
  question: string;
  openedAt: string;
  status: string;
  answer: string | null;
  title: string | null;
};

export type KpiSnapshot = {
  travaEnvioCotacoes?: { ativa?: boolean; ate?: string; motivo?: string };
  preparoCotacoes2027?: {
    total?: number;
    porProjeto?: Record<string, number> | Array<{ projeto?: string; project?: string; total?: number }>;
    comFornecedorHistoricoExato?: number;
    semFornecedorHistoricoExato?: number;
  };
};

export type HistoryEvent = {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorName: string;
  actorSub: string;
  detail: string;
  finalText: string | null;
  createdAt: string;
};

export type PendingAction = {
  id: string;
  actionType: string;
  entityType: string;
  entityId: string;
  payload: unknown;
  status: string;
  createdAt: string;
  legacy?: unknown;
};

export type SyncMeta = {
  lastSyncAt: string | null;
  source: string;
  status: string;
  message: string;
};

export type Counters = {
  paraDecidir: number;
  aprovacoes: number;
  prontosPc: number;
  duvidas48h: number;
};

export type PanelState = {
  viewer: { name: string; email?: string; role?: "admin" | "viewer"; simulated: boolean; canWrite: boolean };
  sampleData: boolean;
  sync: SyncMeta;
  counters: Counters;
  companies: Company[];
  quotes: Quote[];
  approvals: Approval[];
  orders: PurchaseOrder[];
  alltrack: AlltrackItem[];
  doubts: Doubt[];
  history: HistoryEvent[];
  budgets: ProjectBudget[];
  integrations: { alltrackConfigured: boolean };
  kpiSnapshot: KpiSnapshot | null;
  quoteDecisions: QuoteDecision[];
};

export type QuoteDecision = {
  quoteId: string;
  type: "quote_resolved" | "quote_dismissed" | "quote_ordered";
  ocNumber: string | null;
};

export const STAGE_LABEL: Record<QuoteStage, string> = {
  orcado_aguardando_pc: "Orçado — Aguardando PC",
  aguardando_cadastro: "Aguardando Cadastro",
  aguardando_orcamento: "Aguardando Orçamento",
};

export const STAGE_ORDER: QuoteStage[] = [
  "orcado_aguardando_pc",
  "aguardando_cadastro",
  "aguardando_orcamento",
];

export const STATUS_LABEL: Record<ApprovalStatus, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado — na fila",
  recusado: "Recusado",
  resolvido: "Resolvido",
};

export const KIND_LABEL: Record<ApprovalKind, string> = {
  aprovacao: "Aprovação",
  decisao: "Decisão",
  acompanhamento: "Acompanhamento",
  duvida: "Dúvida",
};

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  bloqueado: "Bloqueado",
  aguardando_emissao: "Aguardando emissão",
  emitido: "Emitido",
};

export function formatBlockReason(reason: string | null | undefined, updatedAt?: string | null, now = Date.now()): string | null {
  if (reason == null) return null;
  const trimmed = reason.trim();
  if (!trimmed) return null;
  const blankApprover = /\b(a confirmar|não informado|nao informado|-)\b/i.test(trimmed);
  const waiting = /aguarda aprova[cç][aã]o/i.test(trimmed) || /de a confirmar/i.test(trimmed);
  if (waiting && (blankApprover || /de a confirmar/i.test(trimmed))) {
    const days = updatedAt ? Math.max(0, Math.floor((now - new Date(updatedAt).getTime()) / 86_400_000)) : null;
    return days == null || Number.isNaN(days) ? "Aguarda aprovação" : `Aguarda aprovação (${days} d)`;
  }
  return trimmed.replace(/\s+de a confirmar/gi, "").replace(/\s{2,}/g, " ").trim();
}

export function isBlankField(value: string | null | undefined): boolean {
  if (value == null) return true;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed === "" ||
    trimmed === "não informado" ||
    trimmed === "nao informado" ||
    trimmed === "null" ||
    trimmed === "undefined" ||
    trimmed === "-" ||
    trimmed === "—"
  );
}

export function displayText(value: string | null | undefined): string | null {
  if (isBlankField(value)) return null;
  return value!.trim();
}

export function withoutRepeatedTitle(title: string, text: string): string {
  const head = title.trim();
  const body = text.trim();
  if (!head || !body) return body;
  if (body.toLocaleLowerCase("pt-BR").startsWith(head.toLocaleLowerCase("pt-BR"))) {
    return body.slice(head.length).replace(/^[\s:—–-]+/, "").trim();
  }
  return body;
}

export function ageLabel(iso: string, now = Date.now()): string {
  const ms = now - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "agora";
  const hours = ms / 36e5;
  const days = Math.floor(hours / 24);
  if (days <= 0) return "hoje";
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

export function approvalPrimaryAction(approval: {
  kind: ApprovalKind | null;
  actionLabel: string | null;
  amountCents: number;
}): { type: "approve" | "approval_resolved"; label: string; allowRefuse: boolean; allowDismiss: boolean } {
  const custom = displayText(approval.actionLabel);
  if (approval.kind === "acompanhamento" || approval.kind === "duvida") {
    return { type: "approval_resolved", label: custom ?? "Marcar resolvido", allowRefuse: false, allowDismiss: true };
  }
  if (approval.kind === "aprovacao" || (approval.kind == null && approval.amountCents > 0)) {
    return { type: "approve", label: custom ?? "Aprovar", allowRefuse: true, allowDismiss: false };
  }
  return { type: "approval_resolved", label: custom ?? "Marcar resolvido", allowRefuse: false, allowDismiss: true };
}

export function missingField(value: string | null | undefined): boolean {
  return isBlankField(value);
}

export function approvalCardTitle(approval: { id: string; supplier: string; reason: string; title?: string | null; project?: string | null; costCenter?: string | null }): string {
  if (!isBlankField(approval.title)) return approval.title!.trim();
  if (!isBlankField(approval.supplier) && !/^rascunho no outlook:/i.test(approval.supplier)) return approval.supplier.trim();
  const summary = approval.reason?.trim() ?? "";
  if (!isBlankField(summary)) {
    return summary.split(/(?<=[.!?])\s+/)[0]?.trim() || summary;
  }
  const fallback = [approval.project, approval.costCenter].map((part) => displayText(part)).filter(Boolean).join(" · ");
  return fallback || approval.id;
}

export function approvalCardBody(approval: { supplier: string; reason: string }, title: string): string | null {
  const summary = approval.reason?.trim() ?? "";
  if (isBlankField(summary)) return null;
  const cleaned = withoutRepeatedTitle(title, summary);
  if (!cleaned || cleaned === title) return null;
  return cleaned;
}
