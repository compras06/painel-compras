"use client";

import { Fragment, useMemo, useState } from "react";
import { Badge, Button, CompanyDot, Empty, Menu, MenuItem, Segmented } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { fastenerValidity } from "@/lib/fasteners";
import { formatDay, humanSummary, humanWarning } from "@/lib/copy";
import { matchesQuery } from "@/lib/search";
import { quotesClosed, quotesToAct, quotesWaiting } from "@/lib/inbox";
import { quoteUrgency, quoteWorkStatus, type QuoteWorkStatus } from "@/lib/quote-status";
import { subjectKey } from "@/lib/dedupe";
import { displayText, type PanelState, type Quote } from "@/lib/types";
import type { DrawerTarget } from "@/components/HomeView";

type View = "agir" | "aguardando" | "encerradas";

const CLOSED = new Set<QuoteWorkStatus>(["pedido", "resolvido", "desconsiderado"]);

export function QuotesBoard({
  state,
  query,
  companyName,
  readyOnly,
  waitingOnly,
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
  readyOnly: boolean;
  waitingOnly?: boolean;
  companyId: string | null;
  project: string | null;
  onClearFilter: () => void;
  onOpen: (target: DrawerTarget) => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  onAction: (payload: Record<string, unknown>, busyKey: string, success?: string) => Promise<boolean>;
  busyId: string | null;
}) {
  const [view, setView] = useState<View>(waitingOnly ? "aguardando" : "agir");
  const [statusFilter, setStatusFilter] = useState<QuoteWorkStatus | "">("");
  const [localCompany, setLocalCompany] = useState(companyId ?? "");
  const [localProject, setLocalProject] = useState(project ?? "");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [ocOpen, setOcOpen] = useState<string | null>(null);
  const [ocDrafts, setOcDrafts] = useState<Record<string, string>>({});

  const projects = useMemo(() => [...new Set(state.quotes.map((quote) => quote.project).filter(Boolean))].sort(), [state.quotes]);

  const pool = view === "agir" ? quotesToAct(state) : view === "aguardando" ? quotesWaiting(state) : quotesClosed(state);
  const visible = pool
    .filter((quote) => {
      const work = quoteWorkStatus(state, quote);
      if (readyOnly && !quote.readyForPc) return false;
      if ((companyId || localCompany) && quote.companyId !== (localCompany || companyId)) return false;
      if ((project || localProject) && quote.project !== (localProject || project)) return false;
      if (statusFilter && work.status !== statusFilter) return false;
      const blob = `${quote.supplier} ${quote.project} ${quote.costCenter} ${quote.itemSummary} ${quote.items.map((item) => item.description).join(" ")}`;
      return matchesQuery(blob, query);
    })
    .sort((a, b) => quoteUrgency(state, a) - quoteUrgency(state, b) || a.supplier.localeCompare(b.supplier, "pt-BR"));

  const seen = new Set<string>();
  const deduped = visible.filter((quote) => {
    const key = subjectKey({
      supplier: quote.supplier,
      company: companyName(quote.companyId),
      document: quote.id,
      item: quote.itemSummary,
    });
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const groups = groupQuotes(deduped, companyName, state);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Cotações</h2>
          <p className="mt-0.5 text-sm text-[var(--muted)]">Tabela por fornecedor. Abra a linha para itens, comparativo e observações.</p>
        </div>
        <Segmented
          value={view}
          onChange={(next) => {
            setView(next);
            setStatusFilter("");
          }}
          options={[
            { id: "agir", label: "Para agir", count: quotesToAct(state).length },
            { id: "aguardando", label: "Aguardando", count: quotesWaiting(state).length },
            { id: "encerradas", label: "Encerradas", count: quotesClosed(state).length },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px]"
          value={localCompany}
          onChange={(event) => setLocalCompany(event.target.value)}
        >
          <option value="">Todas as empresas</option>
          {state.companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </select>
        <select
          className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px]"
          value={localProject}
          onChange={(event) => setLocalProject(event.target.value)}
        >
          <option value="">Todos os projetos</option>
          {projects.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px]"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as QuoteWorkStatus | "")}
        >
          <option value="">Todos os status</option>
          <option value="vencido">Vencido</option>
          <option value="pronto">Pronto para pedido</option>
          <option value="recebido">Orçamento recebido</option>
          <option value="aguardando">Aguardando</option>
          <option value="pedido">Pedido emitido</option>
          <option value="resolvido">Resolvido</option>
          <option value="desconsiderado">Desconsiderado</option>
        </select>
        <p className="ml-auto text-[13px] text-[var(--muted)]">
          {deduped.length} {deduped.length === 1 ? "cotação" : "cotações"}
        </p>
        {companyId || project || readyOnly || localCompany || localProject || statusFilter ? (
          <button
            type="button"
            className="text-[13px] text-[var(--muted)] underline-offset-2 hover:underline"
            onClick={() => {
              setLocalCompany("");
              setLocalProject("");
              setStatusFilter("");
              onClearFilter();
            }}
          >
            Limpar filtros
          </button>
        ) : null}
      </div>

      {state.quotes.length === 0 ? (
        <Empty title="Nenhuma cotação no painel" detail="Quando o snapshot chegar, as cotações aparecem aqui em tabela." />
      ) : deduped.length === 0 ? (
        <Empty title="Nenhuma cotação nesta visão" detail="Troque a visão ou limpe um filtro." />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] md:block">
            <table className="w-full table-fixed text-left text-[13px]">
              <colgroup>
                <col className="w-[16%]" />
                <col className="w-[13%]" />
                <col className="w-[14%]" />
                <col className="w-[14%]" />
                <col className="w-[10%]" />
                <col className="w-[8%]" />
                <col className="w-[11%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead className="sticky top-0 bg-[var(--surface-2)] text-[11px] uppercase tracking-wide text-[var(--muted)]">
                <tr>
                  {["Fornecedor", "Empresa", "Projeto", "Itens", "Valor", "Validade", "Status", "Ação"].map((column) => (
                    <th key={column} className="px-3 py-2 font-medium">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const shut = collapsed[group.key];
                  return (
                    <Fragment key={group.key}>
                      <tr className="border-t border-[var(--border)] bg-[var(--surface-2)]">
                        <td colSpan={8} className="px-3 py-1.5">
                          <button
                            type="button"
                            className="flex items-center gap-2 text-[13px] font-medium"
                            onClick={() => setCollapsed((current) => ({ ...current, [group.key]: !current[group.key] }))}
                          >
                            <span className="text-[var(--faint)]">{shut ? "▸" : "▾"}</span>
                            {group.supplier}
                            <span className="font-normal text-[var(--muted)]">
                              {group.quotes.length} {group.quotes.length === 1 ? "cotação" : "cotações"}
                            </span>
                          </button>
                        </td>
                      </tr>
                      {shut
                        ? null
                        : group.quotes.map((quote) => (
                            <QuoteRows
                              key={quote.id}
                              quote={quote}
                              state={state}
                              company={companyName(quote.companyId)}
                              expanded={expanded === quote.id}
                              ocOpen={ocOpen === quote.id}
                              ocValue={ocDrafts[quote.id] ?? ""}
                              busy={busyId === quote.id}
                              onToggle={() => setExpanded((current) => (current === quote.id ? null : quote.id))}
                              onOpen={() => onOpen({ kind: "quote", id: quote.id })}
                              onCsv={onCsv}
                              onAction={onAction}
                              onOcOpen={() => setOcOpen(quote.id)}
                              onOcChange={(value) => setOcDrafts((current) => ({ ...current, [quote.id]: value }))}
                              onOcCancel={() => setOcOpen(null)}
                              onOcConfirm={() => {
                                const ocNumber = (ocDrafts[quote.id] ?? "").trim();
                                void onAction(
                                  { type: "quote_ordered", entityType: "quote", entityId: quote.id, ocNumber },
                                  quote.id,
                                  "Pedido registrado.",
                                ).then((ok) => {
                                  if (ok) setOcOpen(null);
                                });
                              }}
                            />
                          ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 md:hidden">
            {deduped.map((quote) => {
              const work = quoteWorkStatus(state, quote);
              return (
                <article key={quote.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                  <button type="button" className="w-full text-left" onClick={() => onOpen({ kind: "quote", id: quote.id })}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">{quote.supplier}</p>
                      <StatusBadge status={work.status} label={work.label} />
                    </div>
                    <p className="mt-1 text-[13px] text-[var(--muted)]">
                      {companyName(quote.companyId)}
                      {displayText(quote.project) ? ` · ${quote.project}` : ""}
                    </p>
                    <p className="mt-1 text-[13px]">{quote.itemSummary}</p>
                    {humanWarning(quote.budgetSummary) ?? humanWarning(quote.nextAction) ? (
                      <p className="mt-1 text-[12px] text-[var(--amber)]">{humanWarning(quote.budgetSummary) ?? humanWarning(quote.nextAction)}</p>
                    ) : null}
                    {quote.totalCents > 0 ? <p className="mt-1 text-sm font-medium tabular-nums">{formatBRL(quote.totalCents)}</p> : null}
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function QuoteRows({
  quote,
  state,
  company,
  expanded,
  ocOpen,
  ocValue,
  busy,
  onToggle,
  onOpen,
  onCsv,
  onAction,
  onOcOpen,
  onOcChange,
  onOcCancel,
  onOcConfirm,
}: {
  quote: Quote;
  state: PanelState;
  company: string;
  expanded: boolean;
  ocOpen: boolean;
  ocValue: string;
  busy: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  onAction: (payload: Record<string, unknown>, busyKey: string, success?: string) => Promise<boolean>;
  onOcOpen: () => void;
  onOcChange: (value: string) => void;
  onOcCancel: () => void;
  onOcConfirm: () => void;
}) {
  const work = quoteWorkStatus(state, quote);
  const closed = CLOSED.has(work.status);
  const warning = humanWarning(quote.budgetSummary) ?? humanWarning(quote.nextAction);
  const validity = validityLabel(quote);
  const primary = primaryAction(work.status);

  return (
    <>
      <tr className="border-t border-[var(--border)] hover:bg-[var(--surface-2)]">
        <td className="px-3 py-2">
          <button type="button" className="block max-w-full truncate text-left font-medium" onClick={onToggle}>
            {quote.supplier}
          </button>
          {warning ? <p className="mt-0.5 text-[12px] leading-4 text-[var(--amber)]">{warning}</p> : null}
        </td>
        <td className="truncate px-3 py-2">
          <span className="inline-flex max-w-full items-center gap-1.5">
            <CompanyDot name={company} />
            <span className="truncate">{company}</span>
          </span>
        </td>
        <td className="truncate px-3 py-2">{displayText(quote.project) ?? "Sem projeto"}</td>
        <td className="truncate px-3 py-2 text-[var(--muted)]">{quote.itemSummary}</td>
        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{quote.totalCents > 0 ? formatBRL(quote.totalCents) : "—"}</td>
        <td className={`whitespace-nowrap px-3 py-2 ${work.status === "vencido" ? "text-[var(--rose)]" : "text-[var(--muted)]"}`}>{validity ?? "—"}</td>
        <td className="px-3 py-2">
          <StatusBadge status={work.status} label={work.label} />
        </td>
        <td className="px-2 py-2">
          <div className="flex items-center justify-end gap-1">
            {state.viewer.canWrite && !closed && primary === "pedido" ? (
              <Button variant="primary" className="whitespace-nowrap" disabled={busy} onClick={onOcOpen}>
                Pedido emitido
              </Button>
            ) : (
              <Button onClick={onOpen}>Abrir</Button>
            )}
            {state.viewer.canWrite && !closed ? (
              <Menu>
                <MenuItem onClick={() => onAction({ type: "quote_resolved", entityType: "quote", entityId: quote.id }, quote.id, "Cotação resolvida.")}>
                  Resolvido
                </MenuItem>
                <MenuItem onClick={() => onAction({ type: "quote_dismissed", entityType: "quote", entityId: quote.id }, quote.id, "Cotação desconsiderada.")}>
                  Desconsiderar
                </MenuItem>
                <MenuItem onClick={onOcOpen}>Pedido emitido</MenuItem>
                <MenuItem onClick={() => void onCsv(quote.id, "pc")}>CSV do pedido</MenuItem>
                <MenuItem onClick={() => void onCsv(quote.id, "cadastro")}>CSV de cadastro</MenuItem>
              </Menu>
            ) : null}
          </div>
        </td>
      </tr>
      {ocOpen ? (
        <tr className="border-t border-[var(--border)] bg-[var(--surface-2)]">
          <td colSpan={8} className="px-3 py-2">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                onOcConfirm();
              }}
            >
              <label className="text-[12px] text-[var(--muted)]">
                Número da OC
                <input
                  className="mt-1 block h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px]"
                  value={ocValue}
                  onChange={(event) => onOcChange(event.target.value)}
                  required
                />
              </label>
              <Button variant="primary" disabled={busy} type="submit">
                Confirmar
              </Button>
              <Button onClick={onOcCancel}>Cancelar</Button>
            </form>
          </td>
        </tr>
      ) : null}
      {expanded ? (
        <tr className="border-t border-[var(--border)] bg-[var(--bg)]">
          <td colSpan={8} className="px-4 py-3">
            <QuoteDetail quote={quote} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function QuoteDetail({ quote }: { quote: Quote }) {
  const note = displayText(quote.budgetSummary);
  const warning = humanWarning(quote.budgetSummary);
  return (
    <div className="space-y-3">
      {warning ? <p className="text-[13px] text-[var(--amber)]">{warning}</p> : null}
      {note ? <p className="text-[13px] leading-6">{note}</p> : null}
      {quote.doubtText ? <p className="text-[13px]">{quote.doubtText}</p> : null}
      <div className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[var(--surface-2)] text-[var(--muted)]">
            <tr>
              {["Item", "Qtd", "Total"].map((column) => (
                <th key={column} className="px-2 py-1.5 font-medium">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {quote.items.map((item) => (
              <tr key={item.id} className="border-t border-[var(--border)]">
                <td className="px-2 py-1.5">{item.description}</td>
                <td className="px-2 py-1.5">
                  {item.qty} {item.unit}
                </td>
                <td className="px-2 py-1.5 tabular-nums">{item.totalCents ? formatBRL(item.totalCents) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {quote.comparisons.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[var(--surface-2)] text-[var(--muted)]">
              <tr>
                {["Fornecedor", "Total", "Frete", "Prazo", "Pagamento", "Validade"].map((column) => (
                  <th key={column} className="px-2 py-1.5 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quote.comparisons.map((row) => (
                <tr key={row.id} className="border-t border-[var(--border)]">
                  <td className="px-2 py-1.5">{row.supplier}</td>
                  <td className="px-2 py-1.5">{displayText(row.total) ?? "—"}</td>
                  <td className="px-2 py-1.5">{displayText(row.freight) ?? "—"}</td>
                  <td className="px-2 py-1.5">{displayText(row.leadTime) ?? "—"}</td>
                  <td className="px-2 py-1.5">{displayText(row.payment) ?? "—"}</td>
                  <td className="px-2 py-1.5">{displayText(row.validity) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {humanSummary(quote.nextAction) ? <p className="text-[12px] text-[var(--muted)]">{humanSummary(quote.nextAction)}</p> : null}
    </div>
  );
}

function StatusBadge({ status, label }: { status: QuoteWorkStatus; label: string }) {
  const tone = status === "vencido" ? "danger" : status === "pronto" ? "info" : status === "aguardando" ? "warn" : status === "pedido" || status === "resolvido" ? "ok" : "neutral";
  return <Badge tone={tone}>{label}</Badge>;
}

function validityLabel(quote: Quote): string | null {
  const fastener = fastenerValidity(quote);
  if (fastener === "vencida") return "Venceu";
  if (fastener === "valida") return "7 dias";
  const fromComparison = quote.comparisons.find((row) => row.supplier === quote.supplier)?.validity ?? quote.comparisons[0]?.validity;
  return formatDay(fromComparison);
}

function primaryAction(status: QuoteWorkStatus): "pedido" | "abrir" {
  if (status === "pronto" || status === "vencido" || status === "recebido") return "pedido";
  return "abrir";
}

function groupQuotes(quotes: Quote[], companyName: (id: string | null) => string, state: PanelState) {
  const groups = new Map<string, { key: string; supplier: string; company: string; quotes: Quote[]; urgency: number }>();
  for (const quote of quotes) {
    const company = companyName(quote.companyId);
    const key = `${quote.supplier}::${quote.companyId}`;
    const current = groups.get(key) ?? { key, supplier: quote.supplier, company, quotes: [], urgency: 9 };
    current.quotes.push(quote);
    current.urgency = Math.min(current.urgency, quoteUrgency(state, quote));
    groups.set(key, current);
  }
  return [...groups.values()].sort((a, b) => a.urgency - b.urgency || a.supplier.localeCompare(b.supplier, "pt-BR"));
}
