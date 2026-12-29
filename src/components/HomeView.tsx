"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Empty, Segmented } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { formatDay, relativeAndAbsolute } from "@/lib/copy";
import { approvalAction, buildInbox, INBOX_KIND_LABEL, todayKpis, type InboxItem, type InboxKind } from "@/lib/inbox";
import type { PanelState } from "@/lib/types";

export type HomeTarget =
  | { kind: "precisa" }
  | { kind: "prontos" }
  | { kind: "pedidos" }
  | { kind: "prazos" }
  | { kind: "alltrack" }
  | { kind: "bloqueados" }
  | { kind: "empresa"; companyId: string }
  | { kind: "historico" }
  | { kind: "aguardando" };

export type DrawerTarget =
  | { kind: "quote"; id: string }
  | { kind: "approval"; id: string }
  | { kind: "order"; id: string };

export function HomeView({
  state,
  drafts,
  busyId,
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
  const kpis = useMemo(() => todayKpis(state), [state]);
  const [filter, setFilter] = useState<"todas" | InboxKind>("todas");
  const visible = kpis.inbox.filter((item) => filter === "todas" || item.kind === filter);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Hoje</h2>
        <p className="mt-0.5 text-sm text-[var(--muted)]">O que pede ação agora, na ordem de urgência.</p>
      </div>

      {state.kpiSnapshot?.travaEnvioCotacoes?.ativa ? (
        <p className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--muted)]">
          Envio de novas cotações pausado até {state.kpiSnapshot.travaEnvioCotacoes.ate ?? "04/01/2027"}
          {state.kpiSnapshot.travaEnvioCotacoes.motivo ? ` · ${state.kpiSnapshot.travaEnvioCotacoes.motivo}` : ""}.
        </p>
      ) : null}

      <section className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {kpis.cards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => {
              if (card.id === "hoje") setFilter("todas");
              if (card.id === "cotacoes") onNavigate({ kind: "prontos" });
              if (card.id === "pedidos") onNavigate({ kind: "bloqueados" });
              if (card.id === "aguardando") onNavigate({ kind: "aguardando" });
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-left shadow-[var(--shadow)]"
          >
            <span className="block text-[12px] text-[var(--muted)]">{card.label}</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums tracking-tight">{card.value}</span>
            <span className="mt-1 block text-[11px] text-[var(--faint)]">{card.hint}</span>
          </button>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Caixa de ações</h3>
            <p className="text-[12px] text-[var(--muted)]">
              {kpis.inbox.length} {kpis.inbox.length === 1 ? "item" : "itens"}
            </p>
          </div>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { id: "todas" as const, label: "Todas", count: kpis.inbox.length },
              ...(["aprovar", "decidir", "responder", "acompanhar"] as const)
                .map((kind) => ({ id: kind, label: INBOX_KIND_LABEL[kind], count: kpis.inbox.filter((item) => item.kind === kind).length }))
                .filter((item) => item.count > 0),
            ]}
          />
        </div>

        {visible.length === 0 ? (
          <Empty title="Nada nesta fila" detail="Quando chegar uma aprovação, dúvida ou PC bloqueado, aparece aqui." />
        ) : (
          <ul className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {visible.map((item) => (
              <InboxRow
                key={item.id}
                item={item}
                draft={item.approval ? drafts[item.approval.id] ?? item.approval.draftText : ""}
                busy={busyId === (item.approval?.id ?? item.doubt?.id ?? item.order?.id)}
                canWrite={state.viewer.canWrite}
                onOpen={onOpen}
                onAction={onAction}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function InboxRow({
  item,
  draft,
  busy,
  canWrite,
  onOpen,
  onAction,
}: {
  item: InboxItem;
  draft: string;
  busy: boolean;
  canWrite: boolean;
  onOpen: (target: DrawerTarget) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
}) {
  const action = item.approval ? approvalAction(item.approval) : null;
  return (
    <li className="flex flex-col gap-3 border-t border-[var(--border)] px-3 py-3 first:border-t-0 sm:flex-row sm:items-start sm:justify-between">
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => {
          if (item.approval) onOpen({ kind: "approval", id: item.approval.id });
          else if (item.order) onOpen({ kind: "order", id: item.order.id });
          else if (item.quoteId) onOpen({ kind: "quote", id: item.quoteId });
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={item.late ? "danger" : item.kind === "aprovar" ? "info" : "neutral"}>{INBOX_KIND_LABEL[item.kind]}</Badge>
          <span className="text-sm font-medium">{item.title}</span>
          {item.amountCents > 0 ? <span className="text-[13px] tabular-nums text-[var(--muted)]">{formatBRL(item.amountCents)}</span> : null}
        </div>
        {item.detail ? <p className="mt-1 text-[13px] leading-5 text-[var(--muted)]">{item.detail}</p> : null}
        <p className="mt-1 text-[12px] text-[var(--faint)]">
          {[item.meta ? formatDay(item.meta) ?? item.meta : null, item.doubt ? relativeAndAbsolute(item.doubt.openedAt) : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </button>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {canWrite && item.approval && action ? (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => onAction({ type: action.type, entityType: "approval", entityId: item.approval!.id, draftText: draft }, item.approval!.id)}
          >
            {action.label}
          </Button>
        ) : null}
        {canWrite && item.doubt ? (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => onAction({ type: "resolve_doubt", entityType: "doubt", entityId: item.doubt!.id, answer: "" }, item.doubt!.id)}
          >
            Marcar resolvida
          </Button>
        ) : null}
        {item.order ? <Button onClick={() => onOpen({ kind: "order", id: item.order!.id })}>Abrir PC</Button> : null}
      </div>
    </li>
  );
}

export { buildInbox };
