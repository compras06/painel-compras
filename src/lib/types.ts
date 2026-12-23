export type Scope = "production" | "preview";

export type QuoteStage = "orcado_aguardando_pc" | "aguardando_cadastro" | "aguardando_orcamento";

export type ApprovalStatus = "pendente" | "aprovado" | "recusado";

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
  updatedAt: string;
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
  updatedAt: string;
};

export type AlltrackItem = {
  id: string;
  code: string;
  description: string;
  company: string;
  project: string;
  supplier: string;
  status: string;
  note: string;
  updatedAt: string;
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
  viewer: { name: string; simulated: boolean };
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
};

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  bloqueado: "Bloqueado",
  aguardando_emissao: "Aguardando emissão",
  emitido: "Emitido",
};

export function missingField(value: string | null | undefined): boolean {
  if (value == null) return true;
  const trimmed = value.trim().toLowerCase();
  return trimmed === "" || trimmed === "não informado" || trimmed === "nao informado";
}
