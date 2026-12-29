"use client";

import { useMemo, useState } from "react";
import { formatBRL } from "@/lib/format";
import { fastenerValidity } from "@/lib/fasteners";
import { matchesQuery } from "@/lib/search";
import {
  QUOTE_STATUS_LABEL,
  companyTone,
  quoteUrgency,
  quoteWorkStatus,
  type QuoteWorkStatus,
} from "@/lib/quote-status";
import { subjectKey } from "@/lib/dedupe";
import type { PanelState, Quote } from "@/lib/types";
import type { DrawerTarget } from "@/components/HomeView";

const STATUS_FILTERS: { id: "abertas" | QuoteWorkStatus; label: string }[] = [
  { id: "abertas", label: "Em aberto" },
  { id: "vencido", label: "Vencido" },
  { id: "pronto", label: "Pronto para pedido" },
  { id: "aguardando", label: "Aguardando" },
  { id: "recebido", label: "Orçamento recebido" },
  { id: "pedido", label: "Pedido emitido" },
  { id: "resolvido", label: "Resolvido" },
  { id: "desconsiderado", label: "Desconsiderado" },
];

const CLOSED = new Set<QuoteWorkStatus>(["pedido", "resolvido", "desconsiderado"]);

export function QuotesBoard({
  state,
  query,
  companyName,
  readyOnly,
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
  companyId: string | null;
  project: string | null;
  onClearFilter: () => void;
  onOpen: (target: DrawerTarget) => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  onAction: (payload: Record<string, unknown>, busyKey: string, success?: string) => Promise<boolean>;
  busyId: string | null;
}) {
  const [statusFilter, setStatusFilter] = useState<"abertas" | QuoteWorkStatus>("abertas");
  const [localCompany, setLocalCompany] = useState("");
  const [localProject, setLocalProject] = useState("");
  const [supplier, setSupplier] = useState("");
  const [localQuery, setLocalQuery] = useState("");
  const [ocDrafts, setOcDrafts] = useState<Record<string, string>>({});
  const [ocOpen, setOcOpen] = useState<string | null>(null);

  const projects = useMemo(() => [...new Set(state.quotes.map((quote) => quote.project).filter(Boolean))].sort(), [state.quotes]);
  const suppliers = useMemo(() => [...new Set(state.quotes.map((quote) => quote.supplier).filter(Boolean))].sort(), [state.quotes]);

  const visible = state.quotes
    .filter((quote) => {
      const work = quoteWorkStatus(state, quote);
      if (readyOnly && !quote.readyForPc) return false;
      if (companyId && quote.companyId !== companyId) return false;
      if (project && quote.project !== project) return false;
      if (localCompany && quote.companyId !== localCompany) return false;
      if (localProject && quote.project !== localProject) return false;
      if (supplier && quote.supplier !== supplier) return false;
      if (statusFilter === "abertas" && CLOSED.has(work.status)) return false;
      if (statusFilter !== "abertas" && work.status !== statusFilter) return false;
      const blob = `${quote.id} ${quote.supplier} ${quote.project} ${quote.costCenter} ${quote.itemSummary} ${quote.items.map((item) => item.description).join(" ")}`;
      return matchesQuery(blob, query) && matchesQuery(blob, localQuery);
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
  const activeFilters = [
    companyId ? companyName(companyId) : null,
    project,
    localCompany ? companyName(localCompany) : null,
    localProject || null,
    supplier || null,
    statusFilter !== "abertas" ? QUOTE_STATUS_LABEL[statusFilter] : null,
    readyOnly ? "Prontas para PC" : null,
    localQuery.trim() || null,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Cotações</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Agrupadas por fornecedor e empresa. O status diz o que fazer agora.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setStatusFilter(item.id)}
            className={`rounded-full border px-3 py-1 text-xs ${
              statusFilter === item.id ? "border-[var(--accent)] bg-[var(--surface-2)] text-[var(--text)]" : "border-[var(--border)] text-[var(--muted)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid gap-2 md:grid-cols-4">
        <label className="text-xs text-[var(--muted)]">
          Empresa
          <select
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]"
            value={localCompany}
            onChange={(event) => setLocalCompany(event.target.value)}
          >
            <option value="">Todas</option>
            {state.companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--muted)]">
          Projeto
          <select
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]"
            value={localProject}
            onChange={(event) => setLocalProject(event.target.value)}
          >
            <option value="">Todos</option>
            {projects.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--muted)]">
          Fornecedor
          <select
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]"
            value={supplier}
            onChange={(event) => setSupplier(event.target.value)}
          >
            <option value="">Todos</option>
            {suppliers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--muted)]">
          Busca nesta aba
          <input
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]"
            value={localQuery}
            onChange={(event) => setLocalQuery(event.target.value)}
            placeholder="Código, item, CC"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--muted)]">
        <p>
          {deduped.length} {deduped.length === 1 ? "cotação" : "cotações"}
          {activeFilters.length > 0 ? ` · ${activeFilters.join(" · ")}` : ""}
        </p>
        {activeFilters.length > 0 || companyId || project || readyOnly ? (
          <button
            type="button"
            className="text-[var(--blue)]"
            onClick={() => {
              setStatusFilter("abertas");
              setLocalCompany("");
              setLocalProject("");
              setSupplier("");
              setLocalQuery("");
              onClearFilter();
            }}
          >
            Limpar filtros
          </button>
        ) : null}
      </div>

      {state.quotes.length === 0 ? (
        <Empty title="Nenhuma cotação no painel" detail="Quando a Bia sincronizar o snapshot, as cotações aparecem aqui agrupadas por fornecedor e empresa." />
      ) : deduped.length === 0 ? (
        <Empty title="Nenhuma cotação com esses filtros" detail="Limpe um filtro ou a busca para voltar a ver a fila." />
      ) : (
        groups.map((group) => (
          <section key={group.key} className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
              <div className="flex items-center gap-2">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: companyTone(group.company) }} />
                <h3 className="text-sm font-semibold">
                  {group.supplier}
                  <span className="font-normal text-[var(--muted)]"> · {group.company}</span>
                </h3>
              </div>
              <p className="text-xs text-[var(--muted)]">
                {group.quotes.length} {group.quotes.length === 1 ? "cotação" : "cotações"}
              </p>
            </header>
            <ul>
              {group.quotes.map((quote) => {
                const work = quoteWorkStatus(state, quote);
                const validity = validityLabel(quote);
                const closed = CLOSED.has(work.status);
                return (
                  <li key={quote.id} className="border-t border-[var(--border)] px-4 py-3 first:border-t-0">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen({ kind: "quote", id: quote.id })}>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={work.status} label={work.label} />
                          <span className="text-xs text-[var(--muted)]">{quote.id}</span>
                        </div>
                        <p className="mt-2 text-sm font-medium">{quote.itemSummary}</p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {quote.project} · {quote.costCenter}
                        </p>
                        <p className="mt-2 text-sm">
                          {quote.totalCents > 0 ? <span className="font-semibold">{formatBRL(quote.totalCents)}</span> : null}
                          {validity ? <span className="text-[var(--muted)]">{quote.totalCents > 0 ? " · " : ""}{validity}</span> : null}
                        </p>
                        <p className="mt-1 text-sm text-[var(--muted)]">{quote.nextAction}</p>
                      </button>
                      {state.viewer.canWrite && !closed ? (
                        <div className="flex flex-wrap gap-2 lg:max-w-xs lg:justify-end">
                          <button
                            type="button"
                            disabled={busyId === quote.id}
                            className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs"
                            onClick={() => onAction({ type: "quote_resolved", entityType: "quote", entityId: quote.id }, quote.id, "Cotação marcada como resolvida.")}
                          >
                            Resolvido
                          </button>
                          <button
                            type="button"
                            disabled={busyId === quote.id}
                            className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs"
                            onClick={() => onAction({ type: "quote_dismissed", entityType: "quote", entityId: quote.id }, quote.id, "Cotação desconsiderada.")}
                          >
                            Desconsiderar
                          </button>
                          <button
                            type="button"
                            className="rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-white"
                            onClick={() => setOcOpen(quote.id)}
                          >
                            Pedido emitido
                          </button>
                          <button type="button" className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs" onClick={() => onCsv(quote.id, "pc")}>
                            CSV
                          </button>
                        </div>
                      ) : null}
                    </div>
                    {ocOpen === quote.id ? (
                      <form
                        className="mt-3 flex flex-wrap items-end gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const ocNumber = (ocDrafts[quote.id] ?? "").trim();
                          void onAction(
                            { type: "quote_ordered", entityType: "quote", entityId: quote.id, ocNumber },
                            quote.id,
                            "Pedido registrado com o número da OC.",
                          ).then((ok) => {
                            if (ok) setOcOpen(null);
                          });
                        }}
                      >
                        <label className="text-xs text-[var(--muted)]">
                          Número da OC
                          <input
                            className="mt-1 block rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-sm text-[var(--text)]"
                            value={ocDrafts[quote.id] ?? ""}
                            onChange={(event) => setOcDrafts((current) => ({ ...current, [quote.id]: event.target.value }))}
                            required
                          />
                        </label>
                        <button type="submit" disabled={busyId === quote.id} className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">
                          Confirmar pedido
                        </button>
                        <button type="button" className="px-2 py-1.5 text-xs text-[var(--muted)]" onClick={() => setOcOpen(null)}>
                          Cancelar
                        </button>
                      </form>
                    ) : null}
                    {quote.comparisons.length >= 2 ? <ComparisonStrip quote={quote} /> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function ComparisonStrip({ quote }: { quote: Quote }) {
  return (
    <>
    <div className="mt-3 space-y-2 md:hidden">
      {quote.comparisons.map((row) => (
        <article key={row.id} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
          <p className="font-medium">{row.supplier}</p>
          <p className="mt-1 text-[var(--muted)]">
            {[row.total, row.freight ? `frete ${row.freight}` : null, row.leadTime].filter((value) => value && value !== "não informado").join(" · ")}
          </p>
          <p className="mt-1 text-[var(--muted)]">
            {[row.payment, row.validity ? `validade ${row.validity}` : null].filter((value) => value && value !== "não informado" && value !== "não informada").join(" · ")}
          </p>
        </article>
      ))}
    </div>
    <div className="mt-3 hidden overflow-x-auto rounded-lg border border-[var(--border)] md:block">
      <table className="min-w-[640px] w-full text-left text-xs">
        <caption className="px-3 py-2 text-left text-[var(--muted)]">Comparativo de fornecedores</caption>
        <thead className="bg-[var(--surface-2)] text-[var(--muted)]">
          <tr>
            {["Fornecedor", "Total", "Frete", "Prazo", "Pagamento", "Validade"].map((column) => (
              <th key={column} className="px-3 py-2 font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {quote.comparisons.map((row) => (
            <tr key={row.id} className="border-t border-[var(--border)]">
              <td className="px-3 py-2">{row.supplier}</td>
              <td className="px-3 py-2">{row.total && row.total !== "não informado" ? row.total : ""}</td>
              <td className="px-3 py-2">{row.freight && row.freight !== "não informado" ? row.freight : ""}</td>
              <td className="px-3 py-2">{row.leadTime && row.leadTime !== "não informado" ? row.leadTime : ""}</td>
              <td className="px-3 py-2">{row.payment && row.payment !== "não informado" ? row.payment : ""}</td>
              <td className="px-3 py-2">{row.validity && row.validity !== "não informado" ? row.validity : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function StatusBadge({ status, label }: { status: QuoteWorkStatus; label: string }) {
  const tone =
    status === "vencido"
      ? "bg-rose-500/15 text-[var(--rose)]"
      : status === "pronto"
        ? "bg-sky-500/15 text-[var(--blue)]"
        : status === "aguardando"
          ? "bg-amber-500/15 text-[var(--amber)]"
          : status === "pedido" || status === "resolvido"
            ? "bg-emerald-500/15 text-[var(--ok)]"
            : "bg-[var(--surface-2)] text-[var(--text)]";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>{label}</span>;
}

function validityLabel(quote: Quote): string {
  const fastener = fastenerValidity(quote);
  if (fastener === "vencida") return "Validade vencida · fixador vale 7 dias";
  if (fastener === "valida") return "Válida · fixador vale 7 dias";
  const fromComparison = quote.comparisons.find((row) => row.supplier === quote.supplier)?.validity ?? quote.comparisons[0]?.validity;
  if (fromComparison && fromComparison !== "não informado") return `Validade ${fromComparison}`;
  return "";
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

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8">
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-sm text-[var(--muted)]">{detail}</p>
    </div>
  );
}
