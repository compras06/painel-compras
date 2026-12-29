"use client";

import { useMemo, useState } from "react";
import { Button, Empty, companyTone } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { cleanHistoryDetail, relativeAndAbsolute } from "@/lib/copy";
import { approvalAction, INBOX_KIND_LABEL, todayKpis, type InboxItem, type InboxKind } from "@/lib/inbox";
import type { PanelState } from "@/lib/types";
import { stampFromState } from "@/lib/quotes-view";
import { useNow } from "@/lib/use-now";

export type HomeTarget =
  | { kind: "precisa" }
  | { kind: "prontos" }
  | { kind: "pedidos" }
  | { kind: "prazos" }
  | { kind: "alltrack" }
  | { kind: "bloqueados" }
  | { kind: "empresa"; companyId: string }
  | { kind: "historico" }
  | { kind: "aguardando" }
  | { kind: "csvs" }
  | { kind: "aprovacoes" }
  | { kind: "pendencias" };

export type DrawerTarget =
  | { kind: "quote"; id: string }
  | { kind: "approval"; id: string }
  | { kind: "order"; id: string };

export function HomeView({
  state,
  drafts,
  busyId,
  mode,
  onNavigate,
  onOpen,
  onAction,
}: {
  state: PanelState;
  drafts: Record<string, string>;
  busyId: string | null;
  mode: "inicio" | "depende";
  companyName: (id: string | null) => string;
  onNavigate: (target: HomeTarget) => void;
  onOpen: (target: DrawerTarget) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
}) {
  const now = useNow();
  const stamp = stampFromState(state, now);
  const kpis = useMemo(() => todayKpis(state, stamp), [state, stamp.getTime()]);
  const [filter, setFilter] = useState<"todas" | InboxKind>("todas");
  const urgent = kpis.inbox.filter((item) => item.late || item.kind === "aprovar" || item.kind === "responder").slice(0, 4);
  const visible = kpis.inbox.filter((item) => filter === "todas" || item.kind === filter);

  if (mode === "depende") {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Depende de você</h2>
          <p className="mt-1 text-[15px] text-[var(--muted)]">
            {kpis.inbox.length} {kpis.inbox.length === 1 ? "item depende" : "itens dependem"} de você
          </p>
        </div>
        <FilterRow filter={filter} onFilter={setFilter} inbox={kpis.inbox} />
        {visible.length === 0 ? (
          <Empty title="Nada esperando você agora" detail="Quando chegar uma aprovação, dúvida ou PC bloqueado, aparece aqui." />
        ) : (
          <CompanyInbox state={state} items={visible} drafts={drafts} busyId={busyId} onOpen={onOpen} onAction={onAction} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {urgent.length > 0 ? (
        <section className="rounded-xl border border-[var(--amber)]/45 bg-[rgb(58_42_10_/_0.58)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--amber)]">Urgentes — me cobraram</h2>
            <span className="text-[14px] text-[var(--muted)]">{urgent.length} para tratar primeiro</span>
          </div>
          <div className="space-y-2">
            {urgent.map((item) => (
              <InboxCard
                key={item.id}
                item={item}
                draft={item.approval ? drafts[item.approval.id] ?? item.approval.draftText : ""}
                busy={busyId === (item.approval?.id ?? item.doubt?.id ?? item.order?.id)}
                canWrite={state.viewer.canWrite}
                onOpen={onOpen}
                onAction={onAction}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--faint)]">Depende de você</h2>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {kpis.cards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                if (card.id === "cotacoes" || card.id === "csvs") onNavigate({ kind: "prontos" });
                if (card.id === "aprovacoes") onNavigate({ kind: "aprovacoes" });
                if (card.id === "pendencias") onNavigate({ kind: "pendencias" });
              }}
              className={`cmd-card px-4 py-4 text-left ${card.value > 0 ? "cmd-card-hot" : ""}`}
            >
              <p className="text-[14px] font-semibold uppercase tracking-[0.12em] text-[var(--faint)]">{card.label}</p>
              <p className={`mt-2 text-4xl font-semibold tabular-nums ${card.value === 0 ? "text-[var(--faint)]" : ""}`}>{card.value}</p>
              <p className="mt-1 text-[14px] text-[var(--muted)]">{card.hint}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold">Esperando você</h3>
          <FilterRow filter={filter} onFilter={setFilter} inbox={kpis.inbox} />
        </div>
        {visible.length === 0 ? (
          <div className="rounded-lg border border-[var(--ok)]/30 bg-[var(--ok-bg)] px-4 py-3 text-[15px] text-[var(--ok)]">
            Nada esperando você agora.
          </div>
        ) : (
          <div className="grid gap-2 xl:grid-cols-2">
            {visible.map((item) => (
              <InboxCard
                key={item.id}
                item={item}
                draft={item.approval ? drafts[item.approval.id] ?? item.approval.draftText : ""}
                busy={busyId === (item.approval?.id ?? item.doubt?.id ?? item.order?.id)}
                canWrite={state.viewer.canWrite}
                onOpen={onOpen}
                onAction={onAction}
              />
            ))}
          </div>
        )}
      </section>

      <FilialBars state={state} />
      <BotProduction state={state} />
      <Timeline state={state} />
    </div>
  );
}

function FilterRow({
  filter,
  onFilter,
  inbox,
}: {
  filter: "todas" | InboxKind;
  onFilter: (value: "todas" | InboxKind) => void;
  inbox: InboxItem[];
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {(["todas", "aprovar", "decidir", "responder", "acompanhar"] as const).map((id) => {
        const count = id === "todas" ? inbox.length : inbox.filter((item) => item.kind === id).length;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onFilter(id)}
            className={`min-h-10 rounded-md px-3 text-[14px] ${filter === id ? "bg-[var(--surface-2)] text-[var(--text)]" : "text-[var(--muted)]"}`}
          >
            {id === "todas" ? "Todas" : INBOX_KIND_LABEL[id]} {count}
          </button>
        );
      })}
    </div>
  );
}

function CompanyInbox({
  state,
  items,
  drafts,
  busyId,
  onOpen,
  onAction,
}: {
  state: PanelState;
  items: InboxItem[];
  drafts: Record<string, string>;
  busyId: string | null;
  onOpen: (target: DrawerTarget) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
}) {
  const groups = state.companies
    .map((company) => ({
      company,
      items: items.filter((item) => companyIdOf(item) === company.id),
    }))
    .filter((group) => group.items.length > 0);
  const unknown = items.filter((item) => !companyIdOf(item) || !state.companies.some((company) => company.id === companyIdOf(item)));
  return (
    <div className="grid gap-3 xl:grid-cols-2 2xl:grid-cols-3">
      {groups.map((group) => (
        <section key={group.company.id} className="cmd-card overflow-hidden" style={{ borderTop: `3px solid ${companyTone(group.company.name)}` }}>
          <header className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
            <h3 className="text-[15px] font-semibold">{group.company.name}</h3>
            <span className="text-[13px] text-[var(--faint)]">{group.items.length}</span>
          </header>
          <div className="space-y-2 p-2">
            {group.items.map((item) => (
              <InboxCard
                key={item.id}
                item={item}
                draft={item.approval ? drafts[item.approval.id] ?? item.approval.draftText : ""}
                busy={busyId === (item.approval?.id ?? item.doubt?.id ?? item.order?.id)}
                canWrite={state.viewer.canWrite}
                onOpen={onOpen}
                onAction={onAction}
              />
            ))}
          </div>
        </section>
      ))}
      {unknown.length > 0 ? (
        <section className="cmd-card overflow-hidden">
          <header className="border-b border-[var(--border)] px-3 py-2 text-[15px] font-semibold">Sem empresa</header>
          <div className="space-y-2 p-2">
            {unknown.map((item) => (
              <InboxCard
                key={item.id}
                item={item}
                draft={item.approval ? drafts[item.approval.id] ?? item.approval.draftText : ""}
                busy={busyId === (item.approval?.id ?? item.doubt?.id ?? item.order?.id)}
                canWrite={state.viewer.canWrite}
                onOpen={onOpen}
                onAction={onAction}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function companyIdOf(item: InboxItem): string | null {
  return item.approval?.companyId ?? item.order?.companyId ?? item.doubt?.companyId ?? null;
}

function faltaFor(item: InboxItem): string {
  if (item.kind === "aprovar") return item.approval?.actionLabel ? `${item.approval.actionLabel}.` : "Ler e decidir o envio.";
  if (item.kind === "responder") return "Responder a dúvida.";
  if (item.kind === "acompanhar" && item.order) return "Acompanhar a aprovação do PC.";
  if (item.kind === "decidir") return "Tomar a decisão pedida.";
  return "Resolver o que está pendente.";
}

function InboxCard({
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
  const [open, setOpen] = useState(false);
  return (
    <article className="cmd-card p-3">
      <p className="text-[14px] font-semibold uppercase tracking-wide text-[var(--faint)]">{INBOX_KIND_LABEL[item.kind]}</p>
      <button type="button" className="mt-1 w-full text-left" onClick={() => setOpen((value) => !value)}>
        <p className="wrap-any text-[15px] font-semibold leading-5">{item.title}</p>
        {item.amountCents > 0 ? <p className="mt-1 text-[15px] tabular-nums">{formatBRL(item.amountCents)}</p> : null}
        <p className="mt-2 text-[14px] text-[var(--amber)]">Falta: {faltaFor(item)}</p>
        {open && item.detail ? <p className="wrap-any mt-2 text-[14px] leading-5 text-[var(--muted)]">{item.detail}</p> : null}
        <p className="mt-1 text-[14px] text-[var(--faint)]">
          Quem resolve: Victor
          {item.doubt ? ` · ${relativeAndAbsolute(item.doubt.openedAt)}` : ""}
          {item.order ? ` · PC ${item.order.pcNumber}` : ""}
        </p>
      </button>
      <div className="mt-3 flex flex-wrap gap-2">
        {canWrite && item.approval && action ? (
          <Button variant="primary" disabled={busy} onClick={() => onAction({ type: action.type, entityType: "approval", entityId: item.approval!.id, draftText: draft }, item.approval!.id)}>
            {action.label}
          </Button>
        ) : null}
        {canWrite && item.doubt ? (
          <Button variant="primary" disabled={busy} onClick={() => onAction({ type: "resolve_doubt", entityType: "doubt", entityId: item.doubt!.id, answer: "Resolvida no painel." }, item.doubt!.id)}>
            Marcar resolvida
          </Button>
        ) : null}
        {item.order ? (
          <Button onClick={() => onOpen({ kind: "order", id: item.order!.id })}>
            Abrir PC
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function FilialBars({ state }: { state: PanelState }) {
  const rows = state.companies.map((company) => {
    const open = state.doubts.filter((item) => item.status === "aberta" && item.companyId === company.id).length
      + state.orders.filter((item) => item.status === "bloqueado" && item.companyId === company.id).length
      + state.approvals.filter((item) => item.status === "pendente" && item.companyId === company.id).length;
    const late = state.doubts.filter((item) => item.status === "aberta" && item.companyId === company.id).length;
    return { company, open, late };
  }).filter((row) => row.open > 0);
  const max = Math.max(1, ...rows.map((row) => row.open));
  if (rows.length === 0) return null;
  return (
    <section className="cmd-card p-4">
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--faint)]">Pendências por filial</h3>
      <div className="mt-3 space-y-2">
        {rows.map((row) => (
          <div key={row.company.id} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3">
            <p className="truncate text-[14px]">{row.company.name}</p>
            <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg)]">
              <div className="flex h-full">
                <span className="bg-[var(--rose)]" style={{ width: `${(row.late / max) * 100}%` }} />
                <span className="bg-[var(--blue)]" style={{ width: `${((row.open - row.late) / max) * 100}%` }} />
              </div>
            </div>
            <p className="text-[14px] tabular-nums text-[var(--muted)]">{row.open}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function BotProduction({ state }: { state: PanelState }) {
  const now = useNow();
  const today = (now ?? new Date(0)).toLocaleDateString("pt-BR");
  const todays = state.history.filter((event) => new Date(event.createdAt).toLocaleDateString("pt-BR") === today);
  const chips = [
    { label: "Alltrack", value: todays.filter((event) => event.action === "alltrack").length },
    { label: "E-mails", value: todays.filter((event) => /email/i.test(event.action)).length },
    { label: "Rotina", value: todays.filter((event) => event.action === "interno").length },
    { label: "Cotações abertas", value: state.quotes.length },
    { label: "PCs", value: state.orders.length },
  ];
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--faint)]">Produção dos bots hoje</h3>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {chips.map((chip) => (
          <div key={chip.label} className="cmd-card px-3 py-3">
            <p className="text-2xl font-semibold tabular-nums">{chip.value}</p>
            <p className="text-[14px] text-[var(--muted)]">{chip.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Timeline({ state }: { state: PanelState }) {
  const events = state.history
    .map((event) => ({ ...event, detail: cleanHistoryDetail(event.detail) }))
    .filter((event) => event.detail !== "Registro interno" && event.detail !== "Rotina interna de pedidos")
    .slice(0, 8);
  if (events.length === 0) return null;
  return (
    <section className="cmd-card overflow-hidden">
      <h3 className="border-b border-[var(--border)] px-4 py-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--faint)]">Linha do tempo</h3>
      <ol>
        {events.map((event) => (
          <li key={event.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 border-t border-[var(--border)] px-4 py-2 first:border-t-0">
            <span className="text-[13px] tabular-nums text-[var(--faint)]">
              {new Date(event.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </span>
            <span className="wrap-any text-[14px]">{event.detail}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
