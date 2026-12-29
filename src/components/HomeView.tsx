"use client";

import { formatBRL, formatDateTime, formatPanelDate } from "@/lib/format";
import {
  alltrackActionItems,
  blockedOrders,
  companySummary,
  deadlineItems,
  deadlineLabel,
  kpiTone,
  pendingApprovals,
  pendingOrders,
  readyQuotes,
  recentAutomaticActions,
  staleDoubts,
  urgentQueue,
  type ActionTone,
  type UrgentItem,
} from "@/lib/home";
import { ageLabel, approvalCardBody, approvalCardTitle, approvalPrimaryAction, displayText, KIND_LABEL, type PanelState } from "@/lib/types";

export type HomeTarget =
  | { kind: "precisa" }
  | { kind: "prontos" }
  | { kind: "pedidos" }
  | { kind: "prazos" }
  | { kind: "alltrack" }
  | { kind: "bloqueados" }
  | { kind: "empresa"; companyId: string }
  | { kind: "historico" };

export type DrawerTarget =
  | { kind: "quote"; id: string }
  | { kind: "approval"; id: string }
  | { kind: "order"; id: string };

export function HomeView({
  state,
  drafts,
  busyId,
  companyName,
  onNavigate,
  onOpen,
  onAction,
}: {
  state: PanelState;
  drafts: Record<string, string>;
  busyId: string | null;
  companyName: (id: string | null) => string;
  onNavigate: (target: HomeTarget) => void;
  onOpen: (target: DrawerTarget) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
}) {
  const approvals = pendingApprovals(state);
  const doubts = staleDoubts(state);
  const ready = readyQuotes(state);
  const orders = pendingOrders(state);
  const blocked = blockedOrders(state);
  const deadlines = deadlineItems(state);
  const alltrack = alltrackActionItems(state);
  const queue = urgentQueue(state);
  const pulse = recentAutomaticActions(state.history, 5);
  const overdueDeadlines = deadlines.some((item) => item.days < 0);

  const kpis: {
    id: HomeTarget["kind"];
    label: string;
    value: number;
    tone: ActionTone;
  }[] = [
    {
      id: "precisa",
      label: "Precisa de você",
      value: approvals.length + doubts.length,
      tone: kpiTone(approvals.length + doubts.length, doubts.length > 0),
    },
    {
      id: "prontos",
      label: "Cotações prontas p/ PC",
      value: ready.length,
      tone: kpiTone(ready.length, false),
    },
    {
      id: "pedidos",
      label: "PCs bloqueados / pendentes",
      value: orders.length,
      tone: kpiTone(orders.length, blocked.length > 0),
    },
    {
      id: "prazos",
      label: "Prazos e entregas (7 dias)",
      value: deadlines.length,
      tone: kpiTone(deadlines.length, overdueDeadlines),
    },
    {
      id: "alltrack",
      label: "Alltrack sem fornecedor/ação",
      value: alltrack.length,
      tone: kpiTone(alltrack.length, alltrack.some((item) => item.status.toLowerCase().includes("bloqueado"))),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Início</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">O que pede decisão agora, depois o contexto da operação.</p>
      </div>
      <KpiNotice state={state} />

      <section className="grid grid-cols-2 gap-2 xl:grid-cols-5">
        {kpis.map((kpi) => (
          <button
            key={kpi.id}
            type="button"
            onClick={() => onNavigate({ kind: kpi.id } as HomeTarget)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-left"
          >
            <span className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
              {kpi.tone ? (
                <span
                  aria-hidden
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${kpi.tone === "rose" ? "bg-[var(--rose)]" : "bg-[var(--amber)]"}`}
                />
              ) : null}
              {kpi.label}
            </span>
            <span className="mt-2 block text-2xl font-semibold text-[var(--text)]">{kpi.value}</span>
          </button>
        ))}
      </section>

      {blocked.length > 0 ? (
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
          <p>
            {blocked.length} {blocked.length === 1 ? "PC bloqueado" : "PCs bloqueados"}
            {oldestBlockedDays(blocked) != null
              ? oldestBlockedDays(blocked) === 0
                ? " · o mais antigo é de hoje"
                : ` · o mais antigo há ${oldestBlockedDays(blocked)} d`
              : ""}
          </p>
          <button type="button" className="text-[var(--blue)]" onClick={() => onNavigate({ kind: "bloqueados" })}>
            Ver em Pedidos
          </button>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(16rem,1fr)]">
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold">Precisa de você agora</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">Aprovações, prazos de hoje e dúvidas paradas.</p>
          </div>
          {queue.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-sm text-[var(--muted)]">
              Nada urgente nesta rodada.
            </p>
          ) : (
            queue.map((item) => (
              <UrgentCard
                key={`${item.kind}-${item.id}`}
                item={item}
                companyName={companyName}
                draft={item.kind === "approval" ? drafts[item.id] ?? item.approval.draftText : ""}
                busy={busyId === item.id}
                canWrite={state.viewer.canWrite}
                onOpen={onOpen}
                onAction={onAction}
              />
            ))
          )}
        </section>

        <aside className="space-y-4">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Visão por empresa</h3>
            <div className="space-y-2">
              {state.companies.map((company) => {
                const summary = companySummary(state, company.id);
                return (
                  <button
                    key={company.id}
                    type="button"
                    onClick={() => onNavigate({ kind: "empresa", companyId: company.id })}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          background: company.name.toLowerCase().includes("allservice")
                            ? "var(--allservice)"
                            : company.name.toLowerCase().includes("robótica")
                              ? "var(--robotica)"
                              : "var(--muted)",
                        }}
                      />
                      <span className="min-w-0">
                      <span className="block truncate text-sm">{company.name}</span>
                      <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                        {summary.quotes} cotações · {summary.orders} PCs
                      </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-[var(--muted)]">
                      {summary.blocked > 0 ? <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--rose)]" /> : null}
                      {summary.blocked} bloq.
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Alertas e prazos (7 dias)</h3>
            {deadlines.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-4 text-sm text-[var(--muted)]">
                Nenhum prazo ou entrega nos próximos 7 dias.
              </p>
            ) : (
              <ul className="space-y-2">
                {deadlines.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left"
                      onClick={() => {
                        if (item.approvalId) onOpen({ kind: "approval", id: item.approvalId });
                        else if (item.orderId) onOpen({ kind: "order", id: item.orderId });
                        else if (item.quoteId) onOpen({ kind: "quote", id: item.quoteId });
                        else onNavigate({ kind: "prazos" });
                      }}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-sm">{item.title}</span>
                        <span className="flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                          {item.days <= 1 ? (
                            <span
                              aria-hidden
                              className={`h-1.5 w-1.5 rounded-full ${item.days < 0 ? "bg-[var(--rose)]" : "bg-[var(--amber)]"}`}
                            />
                          ) : null}
                          {deadlineLabel(item.days)}
                        </span>
                      </span>
                      <span className="mt-1 block text-[11px] text-[var(--muted)]">
                        {item.detail} · {item.dateLabel}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Pulso da última rodada da Bia</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Última sincronização: {formatDateTime(state.sync.lastSyncAt)} · {state.sync.message}
            </p>
          </div>
          <button type="button" className="text-sm text-[var(--blue)]" onClick={() => onNavigate({ kind: "historico" })}>
            Ver histórico completo
          </button>
        </div>
        {pulse.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">Ainda não há ações resolvidas nesta rodada.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {pulse.map((event) => (
              <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                <span>
                  {event.detail}
                  <span className="ml-2 text-xs text-[var(--faint)]">{event.entityId}</span>
                </span>
                <span className="text-xs text-[var(--muted)]">{formatDateTime(event.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function oldestBlockedDays(orders: { updatedAt: string }[]): number | null {
  const stamps = orders.map((order) => new Date(order.updatedAt).getTime()).filter((value) => !Number.isNaN(value));
  if (stamps.length === 0) return null;
  return Math.max(0, Math.floor((Date.now() - Math.min(...stamps)) / 86_400_000));
}

function KpiNotice({ state }: { state: PanelState }) {
  const snapshot = state.kpiSnapshot;
  if (!snapshot) return null;
  const lock = snapshot.travaEnvioCotacoes;
  const prep = snapshot.preparoCotacoes2027;
  if (!lock?.ativa && !prep) return null;
  const until = lock?.ate ? lock.ate : "04/01/2027";
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-sm">
      {lock?.ativa ? (
        <p>
          Trava de envio de cotações ativa até {until}
          {lock.motivo ? ` · ${lock.motivo}` : ""}. Os botões do painel continuam liberados.
        </p>
      ) : null}
      {prep ? (
        <p className="mt-1 text-[var(--muted)]">
          Preparo da retomada: {prep.total ?? 108} itens
          {prep.comFornecedorHistoricoExato != null ? ` · ${prep.comFornecedorHistoricoExato} com fornecedor histórico exato` : ""}
          {prep.semFornecedorHistoricoExato != null ? ` · ${prep.semFornecedorHistoricoExato} sem fornecedor histórico exato` : ""}.
        </p>
      ) : null}
    </section>
  );
}

function UrgentCard({
  item,
  companyName,
  draft,
  busy,
  canWrite,
  onOpen,
  onAction,
}: {
  item: UrgentItem;
  companyName: (id: string | null) => string;
  draft: string;
  busy: boolean;
  canWrite: boolean;
  onOpen: (target: DrawerTarget) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
}) {
  if (item.kind === "approval") {
    const approval = item.approval;
    const title = approvalCardTitle(approval);
    const body = approvalCardBody(approval, title);
    const action = approvalPrimaryAction(approval);
    const deadline = displayText(approval.deadline);
    return (
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-medium">{title}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {approval.kind ? `${KIND_LABEL[approval.kind]} · ` : ""}
              {approval.id}
              {deadline ? ` · prazo ${formatPanelDate(deadline)}` : ""}
            </p>
          </div>
          {approval.amountCents > 0 ? <span className="text-sm">{formatBRL(approval.amountCents)}</span> : null}
        </div>
        {body ? <p className="mt-2 text-sm leading-6 text-[var(--text)]">{body}</p> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {canWrite ? (
            <button
              type="button"
              disabled={busy}
              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
              onClick={() =>
                onAction({ type: action.type, entityType: "approval", entityId: approval.id, draftText: draft }, approval.id)
              }
            >
              {action.label}
            </button>
          ) : null}
          <button
            type="button"
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm"
            onClick={() => onOpen({ kind: "approval", id: approval.id })}
          >
            Abrir detalhe
          </button>
        </div>
      </article>
    );
  }

  if (item.kind === "quote") {
    return (
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <p className="text-sm font-medium">{item.quote.supplier}</p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {item.quote.id} · prazo hoje ({item.deadline}) · {companyName(item.quote.companyId)}
        </p>
        <p className="mt-2 text-sm">{item.quote.nextAction}</p>
        <button
          type="button"
          className="mt-3 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm"
          onClick={() => onOpen({ kind: "quote", id: item.quote.id })}
        >
          Abrir detalhe
        </button>
      </article>
    );
  }

  if (item.kind === "order") return null;

  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{displayText(item.doubt.supplier) ?? displayText(item.doubt.question) ?? item.doubt.id}</p>
        <span className="flex items-center gap-1.5 text-[11px] text-[var(--rose)]">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--rose)]" />
          {ageLabel(item.doubt.openedAt)}
        </span>
      </div>
      <p className="mt-2 text-sm leading-6">{item.doubt.question}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {item.doubt.quoteId ? (
          <button
            type="button"
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm"
            onClick={() => onOpen({ kind: "quote", id: item.doubt.quoteId! })}
          >
            Abrir detalhe
          </button>
        ) : item.doubt.orderId ? (
          <button
            type="button"
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm"
            onClick={() => onOpen({ kind: "order", id: item.doubt.orderId! })}
          >
            Abrir detalhe
          </button>
        ) : null}
      </div>
    </article>
  );
}
