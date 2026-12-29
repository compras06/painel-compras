import { randomUUID } from "node:crypto";
import { sql, withTransaction } from "./db";
import { csvSafe, formatBRL } from "./format";
import { internalId, publicId, publicIdRequired } from "./ids";
import { ensureSeed } from "./seed";
import type {
  AlltrackItem,
  Approval,
  ApprovalKind,
  ApprovalStatus,
  Channel,
  Company,
  Counters,
  Doubt,
  HistoryEvent,
  OrderStatus,
  PanelState,
  PendingAction,
  ProjectBudget,
  PurchaseOrder,
  KpiSnapshot,
  Quote,
  QuoteComparison,
  QuoteItem,
  QuoteStage,
  Scope,
  SyncMeta,
} from "./types";
import { approvalPrimaryAction } from "./types";
import { alltrackConfigured, type AlltrackRemoteItem } from "./alltrack-api";

type Actor = { name: string; sub: string };

function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function num(value: unknown): number {
  return Number(value ?? 0);
}

function bool(value: unknown): boolean {
  return value === true || value === "t" || value === "true";
}

async function ensureTitleColumns(): Promise<void> {
  await sql("alter table approvals add column if not exists title text");
  await sql("alter table doubts add column if not exists title text");
}

async function ensureQuoteColumns(): Promise<void> {
  await sql("alter table quotes add column if not exists valid_until text");
  await sql("alter table quotes add column if not exists valid_until_estimated boolean not null default false");
  await sql("alter table quotes add column if not exists status text");
  await sql("alter table quotes add column if not exists compare_group jsonb");
  await sql("alter table quotes add column if not exists proposal_date text");
  await sql("alter table quotes add column if not exists expired boolean not null default false");
  await sql("alter table quotes add column if not exists is_fastener boolean not null default false");
}

export async function loadState(
  scope: Scope,
  viewer: { name: string; email?: string; role?: "admin" | "viewer"; simulated: boolean; canWrite?: boolean },
): Promise<PanelState> {
  await ensureSeed(scope);
  await ensureTitleColumns();
  await ensureQuoteColumns();
  const [
    companies,
    quotes,
    items,
    comparisons,
    approvals,
    orders,
    alltrack,
    doubts,
    history,
    syncRows,
    budgets,
    kpiRows,
    quoteDecisionRows,
  ] = await Promise.all([
    sql<Record<string, unknown>>("select * from companies where scope = $1 order by sort_order", [scope]),
    sql<Record<string, unknown>>("select * from quotes where scope = $1 order by id", [scope]),
    sql<Record<string, unknown>>("select * from quote_items where scope = $1 order by sort_order", [scope]),
    sql<Record<string, unknown>>("select * from quote_comparisons where scope = $1 order by sort_order", [scope]),
    sql<Record<string, unknown>>("select * from approvals where scope = $1 order by updated_at desc", [scope]),
    sql<Record<string, unknown>>("select * from orders where scope = $1 order by pc_number", [scope]),
    sql<Record<string, unknown>>("select * from alltrack_items where scope = $1 order by code", [scope]),
    sql<Record<string, unknown>>("select * from doubts where scope = $1 order by opened_at", [scope]),
    sql<Record<string, unknown>>("select * from history_events where scope = $1 order by created_at desc limit 200", [scope]),
    sql<Record<string, unknown>>("select * from sync_meta where scope = $1", [scope]),
    sql<Record<string, unknown>>("select * from project_budgets where scope = $1 order by project", [scope]),
    sql<Record<string, unknown>>("select payload from kpi_snapshots where scope = $1", [scope]),
    sql<Record<string, unknown>>(
      "select entity_id, action_type, payload from pending_actions where scope = $1 and status = 'pending' and action_type in ('quote_resolved','quote_dismissed','quote_ordered') order by created_at desc",
      [scope],
    ),
  ]);

  const mappedQuotes = mapQuotes(scope, quotes, items, comparisons);
  const mappedApprovals = approvals.map((row) => mapApproval(scope, row));
  const mappedOrders = orders.map((row) => mapOrder(scope, row));
  const mappedDoubts = doubts.map((row) => mapDoubt(scope, row));
  const sync = mapSync(syncRows[0]);

  return {
    viewer: {
      name: viewer.name,
      email: viewer.email,
      role: viewer.role,
      simulated: viewer.simulated,
      canWrite: Boolean(viewer.canWrite),
    },
    sampleData: sync.source === "demonstracao",
    sync,
    counters: countActions(mappedApprovals, mappedQuotes, mappedOrders, mappedDoubts),
    companies: companies.map((row) => mapCompany(scope, row)),
    quotes: mappedQuotes,
    approvals: mappedApprovals,
    orders: mappedOrders,
    alltrack: alltrack.map((row) => mapAlltrack(scope, row)),
    doubts: mappedDoubts,
    history: history.map((row) => mapHistory(scope, row)),
    budgets: budgets.map(mapBudget),
    integrations: { alltrackConfigured: alltrackConfigured() },
    kpiSnapshot: parseKpiSnapshot(kpiRows[0]?.payload),
    quoteDecisions: mapQuoteDecisions(scope, quoteDecisionRows),
  };
}

function mapQuoteDecisions(scope: Scope, rows: Record<string, unknown>[]): PanelState["quoteDecisions"] {
  const seen = new Set<string>();
  const decisions: PanelState["quoteDecisions"] = [];
  for (const row of rows) {
    const quoteId = publicIdRequired(scope, String(row.entity_id));
    if (seen.has(quoteId)) continue;
    const type = String(row.action_type);
    if (type !== "quote_resolved" && type !== "quote_dismissed" && type !== "quote_ordered") continue;
    seen.add(quoteId);
    let ocNumber: string | null = null;
    try {
      const payload = JSON.parse(String(row.payload ?? "{}")) as { ocNumber?: unknown };
      ocNumber = typeof payload.ocNumber === "string" && payload.ocNumber.trim() ? payload.ocNumber.trim() : null;
    } catch {
      ocNumber = null;
    }
    decisions.push({ quoteId, type, ocNumber });
  }
  return decisions;
}

export async function listPending(scope: Scope): Promise<PendingAction[]> {
  await ensureSeed(scope);
  const rows = await sql<Record<string, unknown>>(
    "select * from pending_actions where scope = $1 and status = 'pending' order by created_at",
    [scope],
  );
  return rows.map((row) => ({
    id: publicIdRequired(scope, String(row.id)),
    actionType: String(row.action_type),
    entityType: String(row.entity_type),
    entityId: publicIdRequired(scope, String(row.entity_id)),
    payload: safeJson(String(row.payload)),
    status: String(row.status),
    createdAt: iso(row.created_at) ?? "",
    legacy: legacyOf(safeJson(String(row.payload))),
  }));
}

export type ActionInput = {
  type: "approve" | "refuse" | "save_edit" | "generate_csv" | "resolve_doubt" | "quote_resolved" | "quote_dismissed" | "quote_ordered" | "approval_resolved" | "approval_dismissed";
  entityType: "approval" | "quote" | "order" | "doubt";
  entityId: string;
  draftText?: string;
  csvKind?: "pc" | "cadastro";
  answer?: string;
  ocNumber?: string;
};

export async function applyAction(scope: Scope, actor: Actor, input: ActionInput): Promise<PanelState> {
  await ensureSeed(scope);
  const entityId = internalId(scope, input.entityId);

  if (input.type === "save_edit" || input.type === "approve" || input.type === "refuse" || input.type === "approval_resolved" || input.type === "approval_dismissed") {
    if (input.entityType !== "approval") throw new Error("Ação de aprovação exige um card de aprovação.");
    const draft = input.draftText?.trim() ?? "";
    if (input.type === "approve" && draft.length === 0) throw new Error("O texto do rascunho não pode ficar vazio.");
    if (draft.length > 4000) throw new Error("O rascunho ultrapassa 4.000 caracteres.");
    await decideApproval(scope, actor, entityId, input.type, draft);
  } else if (input.type === "generate_csv") {
    if (input.entityType !== "quote") throw new Error("CSV só pode ser gerado a partir de uma cotação.");
    await recordCsv(scope, actor, entityId, input.csvKind ?? "pc");
  } else if (input.type === "resolve_doubt") {
    if (input.entityType !== "doubt") throw new Error("Informe a dúvida a encerrar.");
    await resolveDoubt(scope, actor, entityId, input.answer ?? input.draftText ?? "");
  } else if (input.type === "quote_resolved" || input.type === "quote_dismissed" || input.type === "quote_ordered") {
    if (input.entityType !== "quote") throw new Error("Ação de cotação exige uma cotação.");
    await decideQuote(scope, actor, entityId, input.type, input.ocNumber ?? "");
  } else {
    throw new Error("Ação não reconhecida.");
  }

  return loadState(scope, { name: actor.name, simulated: false });
}

async function decideApproval(
  scope: Scope,
  actor: Actor,
  approvalId: string,
  type: "save_edit" | "approve" | "refuse" | "approval_resolved" | "approval_dismissed",
  draft: string,
): Promise<void> {
  const rows = await sql<Record<string, unknown>>("select * from approvals where scope = $1 and id = $2", [scope, approvalId]);
  const current = rows[0];
  if (!current) throw new Error("Aprovação não encontrada.");
  if (String(current.status) !== "pendente" && type !== "save_edit") {
    throw new Error("Esta aprovação já foi decidida.");
  }
  if (String(current.status) !== "pendente" && type === "save_edit") {
    throw new Error("O rascunho só pode ser editado enquanto a aprovação estiver pendente.");
  }

  const nextText = draft || String(current.draft_text);
  const now = new Date().toISOString();

  await withTransaction(async (query) => {
    if (type === "save_edit") {
      await query(
        "update approvals set draft_text = $1, updated_at = $2 where scope = $3 and id = $4",
        [nextText, now, scope, approvalId],
      );
      await insertHistory(query, scope, actor, "approval", approvalId, "rascunho_salvo", "Rascunho editado e salvo.", nextText, now);
      return;
    }

    const kind = parseKind(current.kind);
    const amount = Number(current.amount_cents ?? 0);
    const rule = approvalPrimaryAction({ kind, actionLabel: current.action_label ? String(current.action_label) : null, amountCents: amount });
    if ((type === "approve" || type === "refuse") && rule.type !== "approve") {
      throw new Error("Este card não é uma aprovação. Marque como resolvido.");
    }
    if ((type === "approval_resolved" || type === "approval_dismissed") && rule.type === "approve") {
      throw new Error("Este card pede aprovação ou recusa.");
    }
    const status: ApprovalStatus = type === "approve" ? "aprovado" : type === "refuse" ? "recusado" : "resolvido";
    await query(
      `update approvals
       set draft_text = $1, final_text = $1, status = $2, decision_by = $3, decision_at = $4, updated_at = $4
       where scope = $5 and id = $6`,
      [nextText, status, actor.name, now, scope, approvalId],
    );
    const detail =
      type === "approve"
        ? `Aprovado por ${actor.name}. Texto final gravado e enviado para a fila.`
        : type === "refuse"
          ? `Recusado por ${actor.name}.`
          : type === "approval_dismissed"
            ? `Desconsiderado por ${actor.name}.`
            : `Resolvido por ${actor.name}.`;
    await insertHistory(query, scope, actor, "approval", approvalId, status, detail, nextText, now);
    await query(
      `insert into pending_actions (id, scope, action_type, entity_type, entity_id, payload, status, created_at)
       values ($1,$2,$3,'approval',$4,$5,'pending',$6)`,
      [
        internalId(scope, `ACT-${randomUUID()}`),
        scope,
        type,
        approvalId,
        JSON.stringify({
          approvalId: publicIdRequired(scope, approvalId),
          status,
          finalText: nextText,
          decidedBy: actor.name,
          decidedAt: now,
        }),
        now,
      ],
    );
  });

  if (type === "approve" || type === "refuse" || type === "approval_resolved" || type === "approval_dismissed") {
    await notifyWebhook({
      type,
      entityType: "approval",
      entityId: publicIdRequired(scope, approvalId),
      finalText: nextText,
      decidedBy: actor.name,
    });
  }
}

async function recordCsv(scope: Scope, actor: Actor, quoteId: string, kind: "pc" | "cadastro"): Promise<void> {
  const rows = await sql<Record<string, unknown>>("select id from quotes where scope = $1 and id = $2", [scope, quoteId]);
  if (!rows[0]) throw new Error("Cotação não encontrada.");
  const now = new Date().toISOString();
  await withTransaction(async (query) => {
    await insertHistory(
      query,
      scope,
      actor,
      "quote",
      quoteId,
      "csv_gerado",
      `CSV de ${kind === "pc" ? "pedido" : "cadastro"} gerado.`,
      null,
      now,
    );
    await query(
      `insert into pending_actions (id, scope, action_type, entity_type, entity_id, payload, status, created_at)
       values ($1,$2,'generate_csv','quote',$3,$4,'pending',$5)`,
      [
        internalId(scope, `ACT-${randomUUID()}`),
        scope,
        quoteId,
        JSON.stringify({ quoteId: publicIdRequired(scope, quoteId), kind }),
        now,
      ],
    );
  });
}

async function decideQuote(
  scope: Scope,
  actor: Actor,
  quoteId: string,
  type: "quote_resolved" | "quote_dismissed" | "quote_ordered",
  ocNumber: string,
): Promise<void> {
  const rows = await sql<Record<string, unknown>>("select id from quotes where scope = $1 and id = $2", [scope, quoteId]);
  if (!rows[0]) throw new Error("Cotação não encontrada.");
  const oc = ocNumber.trim();
  if (type === "quote_ordered" && !oc) throw new Error("Informe o número da OC.");
  const now = new Date().toISOString();
  const action = type === "quote_ordered" ? "pedido_emitido" : type === "quote_dismissed" ? "cotacao_desconsiderada" : "cotacao_resolvida";
  const detail =
    type === "quote_ordered" ? `Pedido emitido com OC ${oc}.` : type === "quote_dismissed" ? "Cotação desconsiderada." : "Cotação marcada como resolvida.";
  await withTransaction(async (query) => {
    await query("update quotes set next_action = $1, updated_at = $2 where scope = $3 and id = $4", [detail, now, scope, quoteId]);
    await insertHistory(query, scope, actor, "quote", quoteId, action, detail, oc || null, now);
    await query(
      `insert into pending_actions (id, scope, action_type, entity_type, entity_id, payload, status, created_at)
       values ($1,$2,$3,'quote',$4,$5,'pending',$6)`,
      [
        internalId(scope, `ACT-${randomUUID()}`),
        scope,
        type,
        quoteId,
        JSON.stringify({ quoteId: publicIdRequired(scope, quoteId), ocNumber: oc || null, decidedBy: actor.name, decidedAt: now }),
        now,
      ],
    );
  });
}

async function resolveDoubt(scope: Scope, actor: Actor, doubtId: string, answer: string): Promise<void> {
  const rows = await sql<Record<string, unknown>>("select * from doubts where scope = $1 and id = $2", [scope, doubtId]);
  if (!rows[0]) throw new Error("Dúvida não encontrada.");
  const textAnswer = answer.trim();
  if (!textAnswer) throw new Error("Informe a resposta da dúvida.");
  if (textAnswer.length > 4000) throw new Error("A resposta ultrapassa 4.000 caracteres.");
  const now = new Date().toISOString();
  await withTransaction(async (query) => {
    await query("update doubts set status = 'resolvida', answer = $1 where scope = $2 and id = $3", [textAnswer, scope, doubtId]);
    const quoteId = rows[0].quote_id ? String(rows[0].quote_id) : null;
    if (quoteId) {
      await query("update quotes set doubt_open = false, updated_at = $1 where scope = $2 and id = $3", [now, scope, quoteId]);
    }
    await insertHistory(query, scope, actor, "doubt", doubtId, "duvida_resolvida", "Dúvida respondida.", textAnswer, now);
    await query(
      `insert into pending_actions (id, scope, action_type, entity_type, entity_id, payload, status, created_at)
       values ($1,$2,'resolve_doubt','doubt',$3,$4,'pending',$5)`,
      [
        internalId(scope, `ACT-${randomUUID()}`),
        scope,
        doubtId,
        JSON.stringify({
          doubtId: publicIdRequired(scope, doubtId),
          answer: textAnswer,
          answeredBy: actor.name,
          answeredAt: now,
        }),
        now,
      ],
    );
  });
}

export async function ackPending(scope: Scope, ids: string[], status: "applied" | "consumed"): Promise<number> {
  await ensureSeed(scope);
  const now = new Date().toISOString();
  let updated = 0;
  for (const id of ids) {
    const rows = await sql<{ id: string }>(
      `update pending_actions set status = $1, processed_at = $2
       where scope = $3 and id = $4 and status = 'pending'
       returning id`,
      [status, now, scope, internalId(scope, id)],
    );
    updated += rows.length;
  }
  return updated;
}

export async function buildCsv(scope: Scope, quoteId: string, kind: "pc" | "cadastro"): Promise<{ filename: string; body: string }> {
  await ensureSeed(scope);
  const id = internalId(scope, quoteId);
  const quotes = await sql<Record<string, unknown>>("select * from quotes where scope = $1 and id = $2", [scope, id]);
  const quote = quotes[0];
  if (!quote) throw new Error("Cotação não encontrada.");
  const items = await sql<Record<string, unknown>>(
    "select * from quote_items where scope = $1 and quote_id = $2 order by sort_order",
    [scope, id],
  );
  const publicQuote = publicIdRequired(scope, id);
  if (kind === "pc") {
    const supplier = quote.supplier_code ? String(quote.supplier_code) : String(quote.supplier);
    const store = quote.store ? String(quote.store) : "01";
    const payment = quote.payment_terms ? String(quote.payment_terms) : "";
    const nature = quote.nature ? String(quote.nature) : "";
    const lines = [
      "FORNECEDOR;LOJA;CONDICAO DE PAGAMENTO;MOEDA;NATUREZA;;",
      `${csvSafe(supplier)};${csvSafe(store)};${csvSafe(payment)};1;${csvSafe(nature)};;`,
      "CODIGO DO PRODUTO;QUANTIDADE;PRC UNITARIO;OBS INTERNA;CENTRO DE CUSTO;CONTA CONTABIL;DATA PREVISTA DE ENTREGA",
    ];
    for (const item of items) {
      const lineCc = item.cost_center ? String(item.cost_center) : String(quote.cost_center);
      lines.push(
        [
          csvSafe(item.protheus_code ? String(item.protheus_code) : ""),
          csvDecimal(num(item.qty), Number.isInteger(num(item.qty)) ? 0 : 3),
          item.unit_cents == null ? "" : csvDecimal(num(item.unit_cents) / 100),
          csvSafe(obsInterna(quote, item, lineCc)),
          csvSafe(lineCc),
          csvSafe(item.account ? String(item.account) : ""),
          csvSafe(item.delivery_date ? String(item.delivery_date) : ""),
        ].join(";"),
      );
    }
    return {
      filename: `${publicQuote}-pc.csv`,
      body: `${lines.join("\r\n")}\r\n`,
    };
  }
  const header = ["FILIAL", "COTACAO", "FORNECEDOR", "COD_PRODUTO", "COD_SB1", "DESCRICAO", "UM", "SITUACAO"];
  const lines = [header.join(";")];
  for (const item of items) {
    const protheus = item.protheus_code ? String(item.protheus_code) : "não informado";
    const sb1 = item.sb1_code ? String(item.sb1_code) : "não informado";
    const missing = !item.protheus_code || !item.sb1_code;
    lines.push(
      [
        csvSafe(String(quote.company_id).split(":")[1] ?? ""),
        csvSafe(publicQuote),
        csvSafe(String(quote.supplier)),
        csvSafe(protheus),
        csvSafe(sb1),
        csvSafe(String(item.description)),
        csvSafe(String(item.unit)),
        csvSafe(missing ? "aguardando cadastro" : "cadastrado"),
      ].join(";"),
    );
  }
  return {
    filename: `${publicQuote}-cadastro.csv`,
    body: `\uFEFF${lines.join("\r\n")}\r\n`,
  };
}

export async function applySync(scope: Scope, actor: Actor, snapshot: Record<string, unknown>): Promise<PanelState> {
  const source = typeof snapshot.source === "string" && snapshot.source.trim() ? snapshot.source.trim().slice(0, 80) : "bia";
  const quotes = asArray(snapshot.quotes, 4000);
  const approvals = asArray(snapshot.approvals, 4000);
  const orders = asArray(snapshot.orders, 4000);
  const alltrack = asArray(snapshot.alltrack, 8000);
  if (!quotes || !approvals || !orders) {
    throw new Error("O snapshot precisa trazer quotes, approvals e orders.");
  }

  await ensureSeed(scope);
  await ensureTitleColumns();
  await ensureQuoteColumns();
  const now = new Date().toISOString();

  await withTransaction(async (query) => {
    await query("delete from quote_items where scope = $1", [scope]);
    await query("delete from quote_comparisons where scope = $1", [scope]);
    await query("delete from quotes where scope = $1", [scope]);
    await query("delete from approvals where scope = $1", [scope]);
    await query("delete from orders where scope = $1", [scope]);
    await query("delete from alltrack_items where scope = $1", [scope]);
    await query("delete from doubts where scope = $1", [scope]);
    await query("delete from project_budgets where scope = $1", [scope]);
    if (snapshot.kpis && typeof snapshot.kpis === "object") {
      await query("delete from kpi_snapshots where scope = $1", [scope]);
    }
    if (source !== "demonstracao") {
      await query("delete from history_events where scope = $1", [scope]);
      await query("delete from pending_actions where scope = $1 and status in ('applied', 'consumed')", [scope]);
    }

    const incomingCompanies = asArray(snapshot.companies, 50) ?? [];
    for (const raw of incomingCompanies) {
      const row = asObj(raw);
      if (!row) continue;
      const companyId = text(row.id, 40);
      const name = text(row.name, 80);
      if (!companyId || !name) continue;
      await query(
        `insert into companies (id, scope, name, sort_order) values ($1,$2,$3,$4)
         on conflict (id) do update set name = excluded.name`,
        [internalId(scope, companyId), scope, name, Math.round(Number(row.sortOrder ?? 99))],
      );
    }

    const companies = await query<{ id: string }>("select id from companies where scope = $1", [scope]);
    const companyIds = new Set(companies.map((row) => publicIdRequired(scope, row.id)));

    for (const raw of quotes) {
      const row = asObj(raw);
      if (!row) continue;
      const quoteId = text(row.id, 40);
      const companyId = text(row.companyId, 40);
      if (!quoteId || !companyId || !companyIds.has(companyId)) continue;
      await query(
        `insert into quotes (
          id, scope, company_id, stage, supplier, project, cost_center, item_summary, total_cents,
          next_action, ready_for_pc, doubt_open, doubt_since, doubt_text, budget_summary, target_cents, released_at,
          supplier_code, store, payment_terms, nature, updated_at,
          valid_until, valid_until_estimated, status, compare_group, proposal_date, expired, is_fastener
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26::jsonb,$27,$28,$29)`,
        [
          internalId(scope, quoteId),
          scope,
          internalId(scope, companyId),
          text(row.stage, 40) ?? "aguardando_orcamento",
          text(row.supplier, 160) ?? "não informado",
          text(row.project, 160) ?? "não informado",
          text(row.costCenter, 40) ?? "não informado",
          text(row.itemSummary, 400) ?? "não informado",
          Math.max(0, Math.round(Number(row.totalCents ?? 0))),
          text(row.nextAction, 240) ?? "Revisar cotação",
          Boolean(row.readyForPc),
          Boolean(row.doubtOpen),
          text(row.doubtSince, 40),
          text(row.doubtText, 500),
          text(row.budgetSummary, 1000) ?? "",
          moneyCents(row.targetCents ?? row.target_cents),
          text(row.releasedAt, 40) ?? text(row.released_at, 40),
          text(row.supplierCode, 40) ?? text(row.supplier_code, 40),
          text(row.store, 12) ?? text(row.loja, 12),
          text(row.paymentTerms, 40) ?? text(row.payment_terms, 40) ?? text(row.condicaoPagamento, 40),
          text(row.nature, 40) ?? text(row.natureza, 40),
          text(row.updatedAt, 40) ?? text(row.updated_at, 40) ?? now,
          isoDate(row.validUntil ?? row.valid_until),
          Boolean(row.validUntilEstimated ?? row.valid_until_estimated),
          text(row.status, 40),
          compareGroupJson(row.compareGroup ?? row.compare_group),
          isoDate(row.proposalDate ?? row.proposal_date),
          Boolean(row.expired),
          Boolean(row.isFastener ?? row.is_fastener),
        ],
      );
      const items = asArray(row.items, 80) ?? [];
      let order = 0;
      for (const itemRaw of items) {
        const item = asObj(itemRaw);
        if (!item) continue;
        order += 1;
        const itemId = text(item.id, 40) ?? `${quoteId}-IT-${order}`;
        await query(
          `insert into quote_items (
            id, scope, quote_id, description, qty, unit, protheus_code, sb1_code, unit_cents, total_cents, sort_order,
            cost_center, account, delivery_date, obs_interna, surplus_packaging
          ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [
            internalId(scope, itemId),
            scope,
            internalId(scope, quoteId),
            text(item.description, 240) ?? "não informado",
            Number(item.qty ?? 0),
            text(item.unit, 12) ?? "UN",
            text(item.protheusCode, 40),
            text(item.sb1Code, 40),
            item.unitCents == null ? null : Math.round(Number(item.unitCents)),
            item.totalCents == null ? null : Math.round(Number(item.totalCents)),
            order,
            text(item.costCenter, 40) ?? text(item.cost_center, 40),
            text(item.account, 40) ?? text(item.contaContabil, 40),
            text(item.deliveryDate, 40) ?? text(item.delivery_date, 40),
            text(item.obsInterna, 240) ?? text(item.obs_interna, 240),
            Boolean(item.surplusPackaging ?? item.surplus_packaging),
          ],
        );
      }
      const comparisons = asArray(row.comparisons, 20) ?? [];
      let cmpOrder = 0;
      for (const cmpRaw of comparisons) {
        const cmp = asObj(cmpRaw);
        if (!cmp) continue;
        cmpOrder += 1;
        await query(
          `insert into quote_comparisons (
            id, scope, quote_id, supplier, total, freight, lead_time, payment, ipi, validity, brand, sort_order
          ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [
            internalId(scope, text(cmp.id, 40) ?? `${quoteId}-CMP-${cmpOrder}`),
            scope,
            internalId(scope, quoteId),
            text(cmp.supplier, 160) ?? "não informado",
            text(cmp.total, 40),
            text(cmp.freight, 40),
            text(cmp.leadTime, 40),
            text(cmp.payment, 40),
            text(cmp.ipi, 40),
            text(cmp.validity, 40),
            text(cmp.brand, 80),
            cmpOrder,
          ],
        );
      }
    }

    for (const raw of approvals) {
      const row = asObj(raw);
      if (!row) continue;
      const approvalId = text(row.id, 40);
      if (!approvalId) continue;
      await query(
        `insert into approvals (
          id, scope, quote_id, channel, recipient, supplier, amount_cents, deadline, reason, refuse_consequence,
          draft_text, status, decision_by, decision_at, final_text, company_id, project, cost_center, kind, action_label, title, updated_at
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [
          internalId(scope, approvalId),
          scope,
          text(row.quoteId, 40) ? internalId(scope, String(row.quoteId)) : null,
          row.channel === "email" ? "email" : "whatsapp",
          text(row.recipient, 160) ?? "não informado",
          text(row.supplier, 160) ?? text(row.title, 160) ?? "não informado",
          Math.max(0, Math.round(Number(row.amountCents ?? 0))),
          text(row.deadline, 40) ?? "não informado",
          text(row.reason, 4000) ?? text(row.title, 4000) ?? "",
          text(row.refuseConsequence, 4000) ?? "",
          text(row.draftText, 4000) ?? "",
          row.status === "aprovado" || row.status === "recusado" || row.status === "resolvido" ? row.status : "pendente",
          text(row.decisionBy, 120),
          text(row.decisionAt, 40),
          text(row.finalText, 4000),
          text(row.companyId, 40) ? internalId(scope, String(row.companyId)) : null,
          text(row.project, 160),
          text(row.costCenter, 40),
          parseKind(row.kind),
          text(row.actionLabel, 80) ?? text(row.action_label, 80),
          text(row.title, 240),
          now,
        ],
      );
    }

    for (const raw of orders) {
      const row = asObj(raw);
      if (!row) continue;
      const orderId = text(row.id, 40);
      const companyId = text(row.companyId, 40);
      if (!orderId || !companyId || !companyIds.has(companyId)) continue;
      const status = row.status === "bloqueado" || row.status === "emitido" ? row.status : "aguardando_emissao";
      await query(
        `insert into orders (
          id, scope, quote_id, pc_number, company_id, supplier, project, cost_center, item_summary,
          total_cents, status, block_reason, next_action, issued_at, released_at, updated_at
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          internalId(scope, orderId),
          scope,
          text(row.quoteId, 40) ? internalId(scope, String(row.quoteId)) : null,
          text(row.pcNumber, 40) ?? orderId,
          internalId(scope, companyId),
          text(row.supplier, 160) ?? "não informado",
          text(row.project, 160) ?? "não informado",
          text(row.costCenter, 40) ?? "não informado",
          text(row.itemSummary, 400) ?? "não informado",
          Math.max(0, Math.round(Number(row.totalCents ?? 0))),
          status,
          text(row.blockReason, 400),
          text(row.nextAction, 240) ?? "Revisar pedido",
          text(row.issuedAt, 40) ?? text(row.issued_at, 40),
          text(row.releasedAt, 40) ?? text(row.released_at, 40),
          now,
        ],
      );
    }

    for (const raw of alltrack ?? []) {
      const row = asObj(raw);
      if (!row) continue;
      const itemId = text(String(row.id ?? row.code ?? ""), 80);
      if (!itemId) continue;
      await query(
        `insert into alltrack_items (
          id, scope, code, description, company, project, assembly, cost_center, supplier, status, note,
          target_cents, purchased_cents, released_at, promised_at, delivered_at, pc_issued_at, invoice_status, closed, updated_at
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
        alltrackValues(scope, itemId, row, now),
      );
    }

    const doubts = asArray(snapshot.doubts, 200) ?? [];
    for (const raw of doubts) {
      const row = asObj(raw);
      if (!row) continue;
      const doubtId = text(row.id, 40);
      if (!doubtId) continue;
      await query(
        `insert into doubts (
          id, scope, quote_id, order_id, company_id, supplier, project, cost_center, question, opened_at, status, title
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          internalId(scope, doubtId),
          scope,
          text(row.quoteId, 40) ? internalId(scope, String(row.quoteId)) : null,
          text(row.orderId, 40) ? internalId(scope, String(row.orderId)) : null,
          text(row.companyId, 40) ? internalId(scope, String(row.companyId)) : null,
          text(row.supplier, 160) ?? "não informado",
          text(row.project, 160) ?? "não informado",
          text(row.costCenter, 40) ?? "não informado",
          text(row.question, 500) ?? "não informado",
          text(row.openedAt, 40) ?? now,
          row.status === "resolvida" ? "resolvida" : "aberta",
          text(row.title, 240),
        ],
      );
    }

    const budgets = asArray(snapshot.budgets, 400) ?? asArray(asObj(snapshot.kpis)?.budgets, 400) ?? [];
    for (const raw of budgets) {
      const row = asObj(raw);
      if (!row) continue;
      const project = text(row.project, 160);
      const costCenter = text(row.costCenter, 40) ?? text(row.cost_center, 40) ?? "";
      const target = moneyCents(row.targetCents ?? row.target_cents);
      if (!project || target == null) continue;
      await query(
        `insert into project_budgets (id, scope, project, cost_center, target_cents) values ($1,$2,$3,$4,$5)`,
        [internalId(scope, `BUD-${costCenter || project}`.slice(0, 80)), scope, project, costCenter, target],
      );
    }

    if (snapshot.kpis && typeof snapshot.kpis === "object") {
      await query(
        `insert into kpi_snapshots (scope, payload, updated_at) values ($1,$2,$3)
         on conflict (scope) do update set payload = excluded.payload, updated_at = excluded.updated_at`,
        [scope, JSON.stringify(snapshot.kpis), now],
      );
    }

    const history = asArray(snapshot.history, 400) ?? [];
    for (const raw of history) {
      const row = asObj(raw);
      if (!row) continue;
      const historyId = text(row.id, 60) ?? `HIS-${randomUUID()}`;
      await insertHistory(
        query,
        scope,
        { name: text(row.actorName, 120) ?? actor.name, sub: text(row.actorSub, 80) ?? actor.sub },
        text(row.entityType, 40) ?? "painel",
        text(row.entityId, 80) ?? "painel",
        text(row.action, 40) ?? "sync",
        text(row.detail, 500) ?? "Evento sincronizado.",
        text(row.finalText, 4000),
        text(row.createdAt, 40) ?? now,
      );
      void historyId;
    }

    await query(
      `insert into sync_meta (scope, last_sync_at, source, status, message)
       values ($1,$2,$3,'sincronizado',$4)
       on conflict (scope) do update set last_sync_at = excluded.last_sync_at, source = excluded.source, status = excluded.status, message = excluded.message`,
      [scope, now, source, `Snapshot recebido de ${source}.`],
    );
    await insertHistory(query, scope, actor, "sync", "painel", "sync", `Snapshot atualizado por ${source}.`, null, now);
  });

  return loadState(scope, { name: actor.name, simulated: false });
}

async function insertHistory(
  query: typeof sql,
  scope: Scope,
  actor: Actor,
  entityType: string,
  entityId: string,
  action: string,
  detail: string,
  finalText: string | null,
  createdAt: string,
): Promise<void> {
  await query(
    `insert into history_events (
      id, scope, entity_type, entity_id, action, actor_name, actor_sub, detail, final_text, created_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [internalId(scope, `HIS-${randomUUID()}`), scope, entityType, entityId, action, actor.name, actor.sub, detail, finalText, createdAt],
  );
}

async function notifyWebhook(payload: Record<string, unknown>): Promise<void> {
  const url = process.env.BIA_WEBHOOK_URL?.trim() ?? "";
  if (!url.startsWith("https://")) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // A decisão já foi gravada. A fila pendente continua disponível para a rotina.
  }
}

function legacyOf(payload: unknown): unknown {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return undefined;
  return "legacy" in payload ? (payload as { legacy?: unknown }).legacy : undefined;
}

function countActions(approvals: Approval[], quotes: Quote[], orders: PurchaseOrder[], doubts: Doubt[]): Counters {
  const pending = approvals.filter((item) => item.status === "pendente").length;
  const ready = quotes.filter((item) => item.readyForPc).length;
  const openDoubts = doubts.filter((item) => item.status === "aberta" && Date.now() - new Date(item.openedAt).getTime() > 48 * 36e5);
  const keys = new Set<string>();
  for (const item of approvals.filter((approval) => approval.status === "pendente")) keys.add(`a:${item.id}`);
  for (const item of orders.filter((order) => order.status === "bloqueado")) keys.add(`o:${item.id}`);
  for (const item of doubts.filter((doubt) => doubt.status === "aberta")) keys.add(`d:${item.id}`);
  return {
    paraDecidir: keys.size,
    aprovacoes: pending,
    prontosPc: ready,
    duvidas48h: openDoubts.length,
  };
}

function mapCompany(scope: Scope, row: Record<string, unknown>): Company {
  return { id: publicIdRequired(scope, String(row.id)), name: String(row.name), sortOrder: num(row.sort_order) };
}

function mapQuotes(
  scope: Scope,
  quotes: Record<string, unknown>[],
  items: Record<string, unknown>[],
  comparisons: Record<string, unknown>[],
): Quote[] {
  return quotes.map((row) => {
    const id = String(row.id);
    return {
      id: publicIdRequired(scope, id),
      companyId: publicIdRequired(scope, String(row.company_id)),
      stage: String(row.stage) as QuoteStage,
      supplier: String(row.supplier),
      project: String(row.project),
      costCenter: String(row.cost_center),
      itemSummary: String(row.item_summary),
      totalCents: num(row.total_cents),
      nextAction: String(row.next_action),
      readyForPc: bool(row.ready_for_pc),
      doubtOpen: bool(row.doubt_open),
      doubtSince: iso(row.doubt_since),
      doubtText: row.doubt_text ? String(row.doubt_text) : null,
      budgetSummary: String(row.budget_summary ?? ""),
      targetCents: row.target_cents == null ? null : num(row.target_cents),
      releasedAt: iso(row.released_at),
      supplierCode: row.supplier_code ? String(row.supplier_code) : null,
      store: row.store ? String(row.store) : null,
      paymentTerms: row.payment_terms ? String(row.payment_terms) : null,
      nature: row.nature ? String(row.nature) : null,
      updatedAt: iso(row.updated_at) ?? "",
      validUntil: row.valid_until ? String(row.valid_until).slice(0, 10) : null,
      validUntilEstimated: bool(row.valid_until_estimated),
      status: row.status ? String(row.status) : null,
      compareGroup: parseCompareGroup(row.compare_group),
      proposalDate: row.proposal_date ? String(row.proposal_date).slice(0, 10) : null,
      expired: bool(row.expired),
      isFastener: bool(row.is_fastener),
      items: items.filter((item) => String(item.quote_id) === id).map((item) => mapItem(scope, item)),
      comparisons: comparisons.filter((item) => String(item.quote_id) === id).map((item) => mapComparison(scope, item)),
    };
  });
}

function mapItem(scope: Scope, row: Record<string, unknown>): QuoteItem {
  return {
    id: publicIdRequired(scope, String(row.id)),
    quoteId: publicIdRequired(scope, String(row.quote_id)),
    description: String(row.description),
    qty: num(row.qty),
    unit: String(row.unit),
    protheusCode: row.protheus_code ? String(row.protheus_code) : null,
    sb1Code: row.sb1_code ? String(row.sb1_code) : null,
    unitCents: row.unit_cents == null ? null : num(row.unit_cents),
    totalCents: row.total_cents == null ? null : num(row.total_cents),
    costCenter: row.cost_center ? String(row.cost_center) : null,
    account: row.account ? String(row.account) : null,
    deliveryDate: row.delivery_date ? String(row.delivery_date) : null,
    obsInterna: row.obs_interna ? String(row.obs_interna) : null,
    surplusPackaging: bool(row.surplus_packaging),
  };
}

function mapComparison(scope: Scope, row: Record<string, unknown>): QuoteComparison {
  return {
    id: publicIdRequired(scope, String(row.id)),
    quoteId: publicIdRequired(scope, String(row.quote_id)),
    supplier: String(row.supplier),
    total: row.total ? String(row.total) : null,
    freight: row.freight ? String(row.freight) : null,
    leadTime: row.lead_time ? String(row.lead_time) : null,
    payment: row.payment ? String(row.payment) : null,
    ipi: row.ipi ? String(row.ipi) : null,
    validity: row.validity ? String(row.validity) : null,
    brand: row.brand ? String(row.brand) : null,
  };
}

function mapApproval(scope: Scope, row: Record<string, unknown>): Approval {
  return {
    id: publicIdRequired(scope, String(row.id)),
    quoteId: publicId(scope, row.quote_id ? String(row.quote_id) : null),
    channel: (row.channel === "email" ? "email" : "whatsapp") as Channel,
    recipient: String(row.recipient),
    supplier: String(row.supplier),
    amountCents: num(row.amount_cents),
    deadline: String(row.deadline),
    reason: String(row.reason),
    refuseConsequence: String(row.refuse_consequence),
    draftText: String(row.draft_text),
    status: String(row.status) as ApprovalStatus,
    decisionBy: row.decision_by ? String(row.decision_by) : null,
    decisionAt: iso(row.decision_at),
    finalText: row.final_text ? String(row.final_text) : null,
    companyId: publicId(scope, row.company_id ? String(row.company_id) : null),
    project: row.project ? String(row.project) : null,
    costCenter: row.cost_center ? String(row.cost_center) : null,
    kind: parseKind(row.kind),
    actionLabel: row.action_label ? String(row.action_label) : null,
    title: row.title ? String(row.title) : null,
    updatedAt: iso(row.updated_at) ?? "",
  };
}

function mapOrder(scope: Scope, row: Record<string, unknown>): PurchaseOrder {
  return {
    id: publicIdRequired(scope, String(row.id)),
    quoteId: publicId(scope, row.quote_id ? String(row.quote_id) : null),
    pcNumber: String(row.pc_number),
    companyId: publicIdRequired(scope, String(row.company_id)),
    supplier: String(row.supplier),
    project: String(row.project),
    costCenter: String(row.cost_center),
    itemSummary: String(row.item_summary),
    totalCents: num(row.total_cents),
    status: String(row.status) as OrderStatus,
    blockReason: row.block_reason ? String(row.block_reason) : null,
    nextAction: String(row.next_action),
    issuedAt: iso(row.issued_at),
    releasedAt: iso(row.released_at),
    updatedAt: iso(row.updated_at) ?? "",
  };
}

function mapAlltrack(scope: Scope, row: Record<string, unknown>): AlltrackItem {
  return {
    id: publicIdRequired(scope, String(row.id)),
    code: String(row.code),
    description: String(row.description),
    company: String(row.company),
    project: String(row.project),
    assembly: row.assembly ? String(row.assembly) : "Sem conjunto",
    costCenter: row.cost_center ? String(row.cost_center) : null,
    supplier: String(row.supplier),
    status: String(row.status),
    note: String(row.note),
    targetCents: row.target_cents == null ? null : num(row.target_cents),
    purchasedCents: row.purchased_cents == null ? null : num(row.purchased_cents),
    releasedAt: iso(row.released_at),
    promisedAt: iso(row.promised_at),
    deliveredAt: iso(row.delivered_at),
    pcIssuedAt: iso(row.pc_issued_at),
    invoiceStatus: row.invoice_status ? String(row.invoice_status) : null,
    closed: bool(row.closed),
    updatedAt: iso(row.updated_at) ?? "",
  };
}

function mapBudget(row: Record<string, unknown>): ProjectBudget {
  return {
    project: String(row.project),
    costCenter: String(row.cost_center),
    targetCents: num(row.target_cents),
  };
}

function mapDoubt(scope: Scope, row: Record<string, unknown>): Doubt {
  return {
    id: publicIdRequired(scope, String(row.id)),
    quoteId: publicId(scope, row.quote_id ? String(row.quote_id) : null),
    orderId: publicId(scope, row.order_id ? String(row.order_id) : null),
    companyId: publicId(scope, row.company_id ? String(row.company_id) : null),
    supplier: String(row.supplier),
    project: String(row.project),
    costCenter: String(row.cost_center),
    question: String(row.question),
    openedAt: iso(row.opened_at) ?? "",
    status: String(row.status),
    answer: row.answer ? String(row.answer) : null,
    title: row.title ? String(row.title) : null,
  };
}

function mapHistory(scope: Scope, row: Record<string, unknown>): HistoryEvent {
  return {
    id: publicIdRequired(scope, String(row.id)),
    entityType: String(row.entity_type),
    entityId: publicIdRequired(scope, String(row.entity_id)),
    action: String(row.action),
    actorName: String(row.actor_name),
    actorSub: String(row.actor_sub),
    detail: String(row.detail),
    finalText: row.final_text ? String(row.final_text) : null,
    createdAt: iso(row.created_at) ?? "",
  };
}

function mapSync(row: Record<string, unknown> | undefined): SyncMeta {
  if (!row) {
    return { lastSyncAt: null, source: "demonstracao", status: "amostra", message: "Dados de demonstração." };
  }
  return {
    lastSyncAt: iso(row.last_sync_at),
    source: String(row.source),
    status: String(row.status),
    message: String(row.message),
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

export async function replaceAlltrackItems(scope: Scope, actor: Actor, items: AlltrackRemoteItem[]): Promise<PanelState> {
  await ensureSeed(scope);
  const now = new Date().toISOString();
  await withTransaction(async (query) => {
    await query("delete from alltrack_items where scope = $1", [scope]);
    for (const item of items) {
      const itemId = text(String(item.id ?? item.item_id ?? item.code ?? ""), 80);
      if (!itemId) continue;
      await query(
        `insert into alltrack_items (
          id, scope, code, description, company, project, assembly, cost_center, supplier, status, note,
          target_cents, purchased_cents, released_at, promised_at, delivered_at, pc_issued_at, invoice_status, closed, updated_at
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
        alltrackValues(scope, itemId, item, now),
      );
    }
    await insertHistory(
      query,
      scope,
      actor,
      "alltrack",
      "painel",
      "alltrack_atualizado",
      `${items.length} itens lidos do Alltrack.`,
      null,
      now,
    );
  });
  return loadState(scope, { name: actor.name, simulated: false, canWrite: true });
}

function alltrackValues(scope: Scope, itemId: string, row: Record<string, unknown>, now: string): unknown[] {
  return [
    internalId(scope, itemId),
    scope,
    text(row.code, 40) ?? text(row.codigo, 40) ?? itemId,
    text(row.description, 240) ?? text(row.descricao, 240) ?? text(row.item, 240) ?? "não informado",
    text(row.company, 80) ?? text(row.empresa, 80) ?? "não informado",
    text(row.project, 160) ?? text(row.projeto, 160) ?? "não informado",
    text(row.assembly, 160) ?? text(row.conjunto, 160) ?? "Sem conjunto",
    text(row.costCenter, 40) ?? text(row.cost_center, 40) ?? text(row.cc, 40),
    text(row.supplier, 160) ?? text(row.fornecedor, 160) ?? "não informado",
    text(row.status, 80) ?? "não informado",
    text(row.note, 500) ?? text(row.nota, 500) ?? text(row.observacao, 500) ?? "",
    moneyCents(row.targetCents ?? row.target_cents ?? row.target ?? row.valor_target ?? row.cbd),
    moneyCents(row.purchasedCents ?? row.purchased_cents ?? row.comprado ?? row.valor_comprado ?? row.valor),
    text(row.releasedAt, 40) ?? text(row.released_at, 40) ?? text(row.liberado_em, 40),
    text(row.promisedAt, 40) ?? text(row.promised_at, 40) ?? text(row.prazo, 40),
    text(row.deliveredAt, 40) ?? text(row.delivered_at, 40) ?? text(row.entregue_em, 40),
    text(row.pcIssuedAt, 40) ?? text(row.pc_issued_at, 40) ?? text(row.pc_emitido_em, 40),
    text(row.invoiceStatus, 80) ?? text(row.invoice_status, 80) ?? text(row.nf_status, 80),
    Boolean(row.closed ?? row.fechado ?? row.concluido),
    now,
  ];
}

function csvDecimal(value: number, digits = 2): string {
  return value.toFixed(digits).replace(".", ",");
}

function obsInterna(quote: Record<string, unknown>, item: Record<string, unknown>, lineCc: string): string {
  const company = String(quote.company_id ?? "");
  const robotics = company.includes("robotica-matriz") || company.includes("robotica-jaragua");
  const cc2199 = lineCc.replace(/\D/g, "") === "2199" || String(quote.cost_center ?? "").replace(/\D/g, "") === "2199";
  const project = String(quote.project ?? "").trim();
  const surplus = item.surplus_packaging === true || item.surplus_packaging === "t" || /sobra|embalagem m[ií]nima/i.test(String(item.description ?? ""));
  if ((robotics || cc2199) && surplus && cc2199) {
    const prefix = project && project !== "não informado" ? project : "PROJETO";
    return `${prefix}-ESTOQUE`;
  }
  let obs = item.obs_interna ? String(item.obs_interna) : project;
  if (robotics || cc2199) obs = obs.replace(/\s*-\s*ORC\b.*$/i, "").trim();
  if (obs.toUpperCase() === "ESTOQUE" && cc2199) {
    const prefix = project && project !== "não informado" ? project : "PROJETO";
    return `${prefix}-ESTOQUE`;
  }
  return obs;
}

function parseKpiSnapshot(payload: unknown): KpiSnapshot | null {
  if (!payload) return null;
  try {
    const value = typeof payload === "string" ? (JSON.parse(payload) as unknown) : payload;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as KpiSnapshot;
  } catch {
    return null;
  }
}

function moneyCents(value: unknown): number | null {
  if (value == null || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount);
}

function asArray(value: unknown, max: number): unknown[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  return value;
}

function asObj(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max);
  const boundary = cut.replace(/\s+\S*$/, "").trim();
  return boundary || cut;
}

function parseKind(value: unknown): ApprovalKind | null {
  return value === "aprovacao" || value === "decisao" || value === "acompanhamento" || value === "duvida" ? value : null;
}

function isoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function compareGroupJson(value: unknown): string | null {
  const group = parseCompareGroup(value);
  return group ? JSON.stringify(group) : null;
}

function parseCompareGroup(value: unknown): Quote["compareGroup"] {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  const group = asObj(raw);
  if (!group) return null;
  const proposalsRaw = asArray(group.proposals, 20) ?? [];
  const proposals = proposalsRaw
    .map((item) => {
      const row = asObj(item);
      if (!row) return null;
      const supplier = text(row.supplier, 160);
      if (!supplier) return null;
      const total = row.totalCents ?? row.total_cents;
      return {
        supplier,
        quoteNumber: text(row.quoteNumber ?? row.quote_number, 40),
        totalCents: total == null || total === "" ? null : Math.round(Number(total)),
        proposalDate: isoDate(row.proposalDate ?? row.proposal_date),
        validUntil: isoDate(row.validUntil ?? row.valid_until),
        validUntilEstimated: Boolean(row.validUntilEstimated ?? row.valid_until_estimated),
        status: text(row.status, 40),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item != null);
  if (proposals.length === 0) return null;
  return {
    id: text(group.id, 80) ?? "cmp",
    proposals,
  };
}
