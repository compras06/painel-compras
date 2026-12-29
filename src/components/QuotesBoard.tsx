"use client";

import { useMemo, useState } from "react";
import { Button, Empty, companyTone } from "@/components/ui";
import { matchesQuery } from "@/lib/search";
import {
  comparisonLine,
  faltaLine,
  humanItem,
  LANE_LABEL,
  needsSupplierChoice,
  quoteLane,
  quoteValidUntil,
  stampFromState,
  quoteValue,
  quotesInLane,
  supplierTitle,
  type QuoteLane,
} from "@/lib/quotes-view";
import { displayText, type PanelState, type Quote } from "@/lib/types";
import type { DrawerTarget } from "@/components/HomeView";
import { useNow } from "@/lib/use-now";

const OPEN_LANES: QuoteLane[] = ["pedido", "cadastro", "vencida", "aguardando"];

export function QuotesBoard({
  state,
  query,
  companyName,
  companyId,
  project,
  onClearFilter,
  onOpen,
  onCsv,
  onAction,
  busyId,
}: {
  state: PanelState;
  query: string;
  companyName: (id: string | null) => string;
  readyOnly?: boolean;
  waitingOnly?: boolean;
  companyId: string | null;
  project: string | null;
  onClearFilter: () => void;
  onOpen: (target: DrawerTarget) => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  onAction: (payload: Record<string, unknown>, busyKey: string, success?: string) => Promise<boolean>;
  busyId: string | null;
}) {
  const [showClosed, setShowClosed] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ aguardando: true });
  const [expanded, setExpanded] = useState<string | null>(null);
  const now = useNow();
  const stamp = stampFromState(state, now);
  const paused = Boolean(state.kpiSnapshot?.travaEnvioCotacoes?.ativa) || (now != null && now < new Date(2027, 0, 4));

  const visible = state.quotes.filter((quote) => {
    if (companyId && quote.companyId !== companyId) return false;
    if (project && quote.project !== project) return false;
    const blob = `${quote.supplier} ${quote.project} ${quote.itemSummary}`;
    return matchesQuery(blob, query);
  });

  const needYou = visible.filter((quote) => {
    const lane = quoteLane(state, quote, stamp);
    return lane === "pedido" || lane === "vencida" || lane === "cadastro";
  });
  const expired = visible.filter((quote) => quoteLane(state, quote, stamp) === "vencida");
  const waiting = visible.filter((quote) => quoteLane(state, quote, stamp) === "aguardando");
  const closed = visible.filter((quote) => quoteLane(state, quote, stamp) === "encerrada");
  const pedido = visible.filter((quote) => quoteLane(state, quote, stamp) === "pedido");
  const cadastro = visible.filter((quote) => quoteLane(state, quote, stamp) === "cadastro");

  const companies = useMemo(() => {
    const ids = [...new Set(visible.map((quote) => quote.companyId))];
    return state.companies.filter((company) => ids.includes(company.id));
  }, [state.companies, visible]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Cotações</h2>
        <p className="mt-1 text-[15px] text-[var(--muted)]">
          {needYou.length} {needYou.length === 1 ? "cotação precisa" : "cotações precisam"} de você
          <span className="text-[var(--rose)]"> · {expired.length} com proposta vencida</span>
          <span> · {waiting.length} aguardando o fornecedor</span>
        </p>
      </div>

      <section className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Kpi label="Aguardando pedido" value={pedido.length} />
        <Kpi label="Proposta vencida" value={expired.length} tone="rose" />
        <Kpi label="Aguardando cadastro" value={cadastro.length} />
        <Kpi label="Aguardando orçamento" value={waiting.length} />
      </section>

      {companyId || project ? (
        <button type="button" className="min-h-10 text-[14px] text-[var(--blue)]" onClick={onClearFilter}>
          Limpar filtro
        </button>
      ) : null}

      {visible.length === 0 ? (
        <Empty title="Nenhuma cotação nesta visão" detail="Quando o snapshot chegar, as cotações aparecem por empresa." />
      ) : (
        <div className="grid gap-3 xl:grid-cols-2 2xl:grid-cols-3">
          {companies.map((company) => {
            const rows = visible.filter((quote) => quote.companyId === company.id && (showClosed || quoteLane(state, quote, stamp) !== "encerrada"));
            return (
              <section key={company.id} className="cmd-card overflow-hidden" style={{ borderTop: `3px solid ${companyTone(company.name)}` }}>
                <header className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
                  <h3 className="text-[15px] font-semibold">{company.name}</h3>
                  <span className="text-[13px] text-[var(--faint)]">{rows.length}</span>
                </header>
                <div className="space-y-2 p-2">
                  {OPEN_LANES.map((lane) => {
                    const items = rows
                      .filter((quote) => quoteLane(state, quote, stamp) === lane)
                      .sort((a, b) => b.totalCents - a.totalCents);
                    if (items.length === 0) return null;
                    const key = `${company.id}:${lane}`;
                    const shut = collapsed[key] ?? lane === "aguardando";
                    return (
                      <div key={lane}>
                        <button
                          type="button"
                          className="flex min-h-10 w-full items-center justify-between rounded-md bg-[var(--surface-2)] px-3 text-left text-[14px] font-medium"
                          onClick={() => setCollapsed((current) => ({ ...current, [key]: !shut }))}
                        >
                          <span>{shut ? "▸" : "▾"} {LANE_LABEL[lane]}</span>
                          <span className="text-[var(--faint)]">{items.length}</span>
                        </button>
                        {shut
                          ? null
                          : items.map((quote) => (
                              <QuoteCard
                                key={quote.id}
                                quote={quote}
                                state={state}
                                stamp={stamp}
                                company={companyName(quote.companyId)}
                                expanded={expanded === quote.id}
                                paused={paused}
                                busy={busyId === quote.id}
                                onToggle={() => setExpanded((current) => (current === quote.id ? null : quote.id))}
                                onOpen={() => onOpen({ kind: "quote", id: quote.id })}
                                onCsv={onCsv}
                                onAction={onAction}
                              />
                            ))}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <button type="button" className="min-h-10 text-[14px] text-[var(--blue)]" onClick={() => setShowClosed((value) => !value)}>
        {showClosed ? "Ocultar encerradas" : `Ver encerradas (${closed.length})`}
      </button>
    </div>
  );
}

function QuoteCard({
  quote,
  state,
  stamp,
  company,
  expanded,
  paused,
  busy,
  onToggle,
  onOpen,
  onCsv,
  onAction,
}: {
  quote: Quote;
  state: PanelState;
  stamp: Date;
  company: string;
  expanded: boolean;
  paused: boolean;
  busy: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  onAction: (payload: Record<string, unknown>, busyKey: string, success?: string) => Promise<boolean>;
}) {
  const lane = quoteLane(state, quote, stamp);
  const compare = comparisonLine(quote);
  const titleName = supplierTitle(quote);
  const until = quoteValidUntil(quote);
  const value = quoteValue(quote);
  const choose = needsSupplierChoice(quote);

  return (
    <article className={`mt-2 rounded-lg border bg-[#171624] p-3 ${lane === "vencida" ? "border-[var(--rose)]/50" : "border-[var(--border)]"}`}>
      <button type="button" className="w-full text-left" onClick={onToggle}>
        <p className="wrap-any text-[14px] uppercase tracking-wide text-[var(--faint)]" title={quote.supplier}>
          {titleName}
        </p>
        <p className="wrap-any mt-1 text-[15px] font-semibold leading-5">{humanItem(quote)}</p>
        {value ? <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p> : null}
        {compare && compare !== titleName ? <p className="wrap-any mt-1 text-[14px] text-[var(--muted)]">{compare}</p> : null}
        {lane !== "aguardando" && lane !== "vencida" ? (
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            O fornecedor respondeu
            {until ? ` · validade ${until.toLocaleDateString("pt-BR")}${quote.validUntilEstimated ? " (estimada)" : ""}` : ""}.
          </p>
        ) : null}
        <p className="mt-2 text-[14px] text-[var(--amber)]">Falta: {faltaLine(state, quote, stamp)}</p>
        {lane === "vencida" && paused ? (
          <p className="mt-1 text-[14px] text-[var(--muted)]">Envio de cotações pausado até 04/01/2027.</p>
        ) : null}
        <p className="mt-1 text-[14px] text-[var(--faint)]">
          Quem resolve: Victor · {company}
        </p>
      </button>
      {state.viewer.canWrite && lane !== "encerrada" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {lane === "vencida" ? (
            <Button variant="primary" disabled={busy} onClick={onOpen}>
              Recotar
            </Button>
          ) : null}
          {lane === "pedido" && !choose && quote.readyForPc ? (
            <Button variant="primary" disabled={busy} onClick={() => void onCsv(quote.id, "pc")}>
              Baixar CSV do pedido
            </Button>
          ) : null}
          {lane === "cadastro" && !choose ? (
            <Button variant="primary" disabled={busy} onClick={() => void onCsv(quote.id, "cadastro")}>
              Baixar CSV de cadastro
            </Button>
          ) : null}
          {choose && lane !== "vencida" ? (
            <Button variant="primary" onClick={onOpen}>
              Comparar
            </Button>
          ) : null}
          {lane === "pedido" || lane === "cadastro" ? (
            <Button
              disabled={busy}
              onClick={() => {
                const ocNumber = window.prompt("Número da OC")?.trim();
                if (!ocNumber) return;
                void onAction({ type: "quote_ordered", entityType: "quote", entityId: quote.id, ocNumber }, quote.id, "Pedido registrado.");
              }}
            >
              Fiz o pedido
            </Button>
          ) : null}
        </div>
      ) : null}
      {expanded ? (
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3 text-[14px] leading-6 text-[var(--muted)]">
          {displayText(quote.budgetSummary) ? <p className="wrap-any">{quote.budgetSummary}</p> : null}
          {quote.items.map((item) => (
            <p key={item.id} className="wrap-any">
              {item.description} · {item.qty} {item.unit}
            </p>
          ))}
        </div>
      ) : null}
    </article>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "rose" }) {
  return (
    <div className="cmd-card px-3 py-3">
      <p className={`text-2xl font-semibold tabular-nums ${tone === "rose" ? "text-[var(--rose)]" : ""}`}>{value}</p>
      <p className="text-[14px] text-[var(--muted)]">{label}</p>
    </div>
  );
}

export { quotesInLane };
