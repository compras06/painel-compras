"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BudgetImpactCard } from "@/components/BudgetImpact";
import { HomeView, type DrawerTarget, type HomeTarget } from "@/components/HomeView";
import { IndicadoresView } from "@/components/IndicadoresView";
import { UsersPanel } from "@/components/UsersPanel";
import { channelLabel, formatBRL, formatDateTime, hoursOpen, isOlderThan48h } from "@/lib/format";
import { fastenerValidity } from "@/lib/fasteners";
import { alltrackNeedsAction, datesInText, isWithinDays, parseBrDate } from "@/lib/home";
import { matchesQuery, searchPanel, type SearchHit } from "@/lib/search";
import {
  ORDER_STATUS_LABEL,
  STAGE_LABEL,
  STAGE_ORDER,
  STATUS_LABEL,
  approvalCardBody,
  approvalCardTitle,
  formatBlockReason,
  isBlankField,
  missingField,
  type Approval,
  type PanelState,
  type PurchaseOrder,
  type Quote,
} from "@/lib/types";

type Section = "inicio" | "indicadores" | "decidir" | "aprovacoes" | "cotacoes" | "pedidos" | "alltrack" | "historico";
type QuoteView = "cards" | "tabela" | "fornecedor";
type DrawerTab = "resumo" | "comparativo" | "arquivos" | "historico";
type ListFilter = "precisa" | "pendentes" | "prontas" | "pendentes_pc" | "bloqueados" | "prazos" | "acao" | null;

const NAV: { id: Section; label: string; short: string }[] = [
  { id: "inicio", label: "Início", short: "Início" },
  { id: "indicadores", label: "Indicadores", short: "KPIs" },
  { id: "decidir", label: "Para decidir", short: "Decidir" },
  { id: "aprovacoes", label: "Aprovações", short: "Aprov." },
  { id: "cotacoes", label: "Cotações", short: "Cot." },
  { id: "pedidos", label: "Pedidos / PCs", short: "PCs" },
  { id: "alltrack", label: "Alltrack", short: "Track" },
  { id: "historico", label: "Histórico", short: "Hist." },
];

export function PainelApp() {
  const [state, setState] = useState<PanelState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("inicio");
  const [listFilter, setListFilter] = useState<ListFilter>(null);
  const [companyFilter, setCompanyFilter] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [quoteView, setQuoteView] = useState<QuoteView>("fornecedor");
  const [menuOpen, setMenuOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("resumo");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [usersOpen, setUsersOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (response.status === 401) {
      window.location.href = "/login";
      throw new Error("Não autenticado.");
    }
    const data = (await response.json()) as PanelState & { error?: string };
    if (!response.ok) throw new Error(data.error || "Não foi possível carregar o painel.");
    setState(data);
    setError(null);
    setDrafts((current) => {
      const next = { ...current };
      for (const approval of data.approvals) {
        if (next[approval.id] == null) next[approval.id] = approval.draftText;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/state", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = "/login";
          return;
        }
        const data = (await response.json()) as PanelState & { error?: string };
        if (!response.ok) throw new Error(data.error || "Não foi possível carregar o painel.");
        if (cancelled) return;
        setState(data);
        setError(null);
        setDrafts((current) => {
          const next = { ...current };
          for (const approval of data.approvals) {
            if (next[approval.id] == null) next[approval.id] = approval.draftText;
          }
          return next;
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Falha ao carregar.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        load().catch(() => undefined);
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        searchRef.current?.focus();
      }
      if (event.key === "Escape") {
        setDrawer(null);
        setSearchOpen(false);
        setSyncOpen(false);
        setMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hits = useMemo(() => (state ? searchPanel(state, query) : []), [state, query]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function runAction(payload: Record<string, unknown>, busyKey: string, success = "Decisão gravada.") {
    setBusyId(busyKey);
    setNotice(null);
    try {
      const response = await fetch("/api/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as PanelState & { error?: string };
      if (!response.ok) throw new Error(data.error || "A ação não foi gravada.");
      setState(data);
      setDrafts((current) => {
        const next = { ...current };
        for (const approval of data.approvals) next[approval.id] = approval.draftText;
        return next;
      });
      setNotice(success);
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Falha ao gravar.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function downloadCsv(quoteId: string, kind: "pc" | "cadastro") {
    const recorded = await runAction(
      { type: "generate_csv", entityType: "quote", entityId: quoteId, csvKind: kind },
      `csv-${quoteId}`,
      "CSV gerado.",
    );
    if (!recorded) return;
    try {
      const response = await fetch(`/api/csv?quoteId=${encodeURIComponent(quoteId)}&kind=${kind}`);
      if (!response.ok) throw new Error("Não foi possível baixar o CSV.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${quoteId}-${kind}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Falha no CSV.");
    }
  }

  function openDrawer(target: DrawerTarget) {
    setDrawer(target);
    setDrawerTab("resumo");
    setSearchOpen(false);
  }

  function goToSection(next: Section) {
    setSection(next);
    setListFilter(null);
    setCompanyFilter(null);
    setProjectFilter(null);
    setMenuOpen(false);
  }

  async function refreshAlltrack() {
    setBusyId("alltrack");
    try {
      const response = await fetch("/api/alltrack/refresh", { method: "POST" });
      const data = (await response.json()) as PanelState & { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível atualizar o Alltrack.");
      setState(data);
      setNotice("Alltrack atualizado.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Falha ao atualizar o Alltrack.");
    } finally {
      setBusyId(null);
    }
  }

  async function importSnapshot(file: File) {
    setBusyId("sync");
    try {
      const text = await file.text();
      const payload = JSON.parse(text) as unknown;
      const response = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as PanelState & { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível importar o snapshot.");
      setState(data);
      setNotice("Snapshot importado.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Falha ao importar o JSON.");
    } finally {
      setBusyId(null);
    }
  }

  function openHomeTarget(target: HomeTarget) {
    if (target.kind === "precisa") {
      setSection("decidir");
      setListFilter("precisa");
      setCompanyFilter(null);
      return;
    }
    if (target.kind === "prontos") {
      setSection("cotacoes");
      setListFilter("prontas");
      setCompanyFilter(null);
      return;
    }
    if (target.kind === "pedidos") {
      setSection("pedidos");
      setListFilter("pendentes_pc");
      setCompanyFilter(null);
      return;
    }
    if (target.kind === "bloqueados") {
      setSection("pedidos");
      setListFilter("bloqueados");
      setCompanyFilter(null);
      return;
    }
    if (target.kind === "prazos") {
      setSection("alltrack");
      setListFilter("prazos");
      setCompanyFilter(null);
      return;
    }
    if (target.kind === "alltrack") {
      setSection("alltrack");
      setListFilter("acao");
      setCompanyFilter(null);
      return;
    }
    if (target.kind === "empresa") {
      setSection("cotacoes");
      setListFilter(null);
      setCompanyFilter(target.companyId);
      return;
    }
    setSection("historico");
    setListFilter(null);
    setCompanyFilter(null);
  }

  function openHit(hit: SearchHit) {
    setQuery("");
    setSearchOpen(false);
    if (hit.approvalId) {
      goToSection("aprovacoes");
      openDrawer({ kind: "approval", id: hit.approvalId });
      return;
    }
    if (hit.orderId && hit.kind === "pedido") {
      goToSection("pedidos");
      openDrawer({ kind: "order", id: hit.orderId });
      return;
    }
    if (hit.quoteId) {
      goToSection("cotacoes");
      openDrawer({ kind: "quote", id: hit.quoteId });
      return;
    }
    goToSection("alltrack");
  }

  if (error && !state) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h1 className="text-lg font-semibold">Painel Compras</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-[var(--muted)]">
        Carregando o painel…
      </main>
    );
  }

  const companyName = (id: string | null) => state.companies.find((company) => company.id === id)?.name ?? "—";

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {menuOpen ? (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 flex-col border-r border-[var(--border)] bg-[var(--sidebar)] transition-transform lg:static lg:translate-x-0 ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="border-b border-[var(--border)] px-4 py-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--faint)]">Grupo Alltech</p>
          <h1 className="mt-1 text-base font-semibold">Painel Compras</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">{state.viewer.name}</p>
          <p className="mt-1 text-[11px] text-[var(--faint)]">{state.viewer.role === "admin" ? "Admin" : "Visualização"}</p>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-3">
          {NAV.map((item) => {
            const count =
              item.id === "decidir"
                ? state.counters.paraDecidir
                : item.id === "aprovacoes"
                  ? state.counters.aprovacoes
                  : item.id === "pedidos"
                    ? state.orders.filter((order) => order.status === "bloqueado").length
                    : null;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goToSection(item.id)}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                  active ? "bg-[var(--surface-2)] text-white" : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-white"
                }`}
              >
                <span>{item.label}</span>
                {count ? (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200">{count}</span>
                ) : null}
              </button>
            );
          })}
        </nav>
        <p className="border-t border-[var(--border)] px-4 py-3 text-[11px] leading-5 text-[var(--faint)]">
          {state.sampleData ? "Dados de demonstração" : "Dados sincronizados"}
        </p>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="z-20 shrink-0 border-b border-[var(--border)] bg-[var(--bg)] px-3 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-lg border border-[var(--border)] px-2.5 py-2 text-sm lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menu"
            >
              Menu
            </button>
            <div className="relative min-w-0 flex-1">
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                placeholder="Buscar fornecedor, PC, projeto/CC ou item"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-white placeholder:text-[var(--faint)]"
                aria-label="Busca global"
              />
              <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--faint)] sm:inline">
                Ctrl+K
              </span>
              {searchOpen && query.trim() ? (
                <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
                  {hits.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-[var(--muted)]">Nenhum resultado.</p>
                  ) : (
                    hits.map((hit) => (
                      <button
                        key={`${hit.kind}-${hit.id}`}
                        type="button"
                        className="block w-full border-b border-[var(--border)] px-3 py-2 text-left last:border-b-0 hover:bg-[var(--surface-2)]"
                        onClick={() => openHit(hit)}
                      >
                        <span className="block text-sm">{hit.title}</span>
                        <span className="block truncate text-xs text-[var(--muted)]">{hit.subtitle}</span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
            {state.viewer.canWrite ? (
              <>
                <button
                  type="button"
                  className="hidden rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs sm:inline"
                  disabled={busyId === "alltrack"}
                  onClick={() => refreshAlltrack()}
                >
                  Atualizar Alltrack
                </button>
                <button
                  type="button"
                  className="hidden rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs md:inline"
                  disabled={busyId === "sync"}
                  onClick={() => fileRef.current?.click()}
                >
                  Importar snapshot JSON
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void importSnapshot(file);
                  }}
                />
              </>
            ) : null}
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-xs">{state.viewer.name}</p>
              <p className="text-[11px] text-[var(--faint)]">{state.viewer.role === "admin" ? "Admin" : "Visualização"}</p>
            </div>
            {state.viewer.role === "admin" ? (
              <button type="button" className="rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs" onClick={() => setUsersOpen(true)}>
                Usuários
              </button>
            ) : null}
            <button
              type="button"
              className="rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs"
              onClick={() => {
                void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                  window.location.href = "/login";
                });
              }}
            >
              Sair
            </button>
            <div className="relative">
              <button
                type="button"
                aria-label="Status de sincronização"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                onClick={() => setSyncOpen((open) => !open)}
              >
                <span className={`h-2 w-2 rounded-full ${state.sync.status === "sincronizado" ? "bg-[var(--ok)]" : "bg-[var(--amber)]"}`} />
              </button>
            </div>
          </div>
          {section === "inicio" ? null : (
            <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
              <Counter label="Para decidir" value={state.counters.paraDecidir} tone="amber" onClick={() => goToSection("decidir")} />
              <Counter label="Aprovações" value={state.counters.aprovacoes} tone="amber" onClick={() => goToSection("aprovacoes")} />
              <Counter label="Prontos p/ PC" value={state.counters.prontosPc} tone="blue" onClick={() => goToSection("cotacoes")} />
              <Counter
                label="Dúvidas >48h"
                value={state.counters.duvidas48h}
                tone="rose"
                onClick={() => {
                  goToSection("decidir");
                  window.setTimeout(() => {
                    document.getElementById("duvidas")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }, 50);
                }}
              />
            </div>
          )}
          {syncOpen ? (
            <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <p className="text-sm font-medium">Sincronização</p>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{state.sync.message}</p>
              <p className="mt-1 text-xs text-[var(--faint)]">
                Origem: {state.sync.source} · Última atualização: {formatDateTime(state.sync.lastSyncAt)}
              </p>
            </div>
          ) : null}
        </header>

        <main className="panel-scroll min-h-0 flex-1 overflow-auto px-3 py-4 pb-24 sm:px-5 lg:pb-4">
          {section === "inicio" ? (
            <HomeView
              state={state}
              drafts={drafts}
              busyId={busyId}
              companyName={companyName}
              onNavigate={openHomeTarget}
              onOpen={openDrawer}
              onAction={runAction}
            />
          ) : null}
          {section === "indicadores" ? (
            <IndicadoresView
              state={state}
              onOpen={openDrawer}
              onFilterProject={(project) => {
                setSection("cotacoes");
                setProjectFilter(project);
                setListFilter(null);
                setCompanyFilter(null);
              }}
            />
          ) : null}
          {section === "decidir" ? (
            <DecideView
              state={state}
              query={query}
              drafts={drafts}
              busyId={busyId}
              companyName={companyName}
              precisaOnly={listFilter === "precisa"}
              onClearFilter={() => setListFilter(null)}
              onDraft={(id, value) => setDrafts((current) => ({ ...current, [id]: value }))}
              onAction={runAction}
              onOpen={openDrawer}
              onCsv={downloadCsv}
            />
          ) : null}
          {section === "aprovacoes" ? (
            <ApprovalsView
              approvals={state.approvals}
              query={query}
              drafts={drafts}
              busyId={busyId}
              pendingOnly={listFilter === "pendentes"}
              canWrite={state.viewer.canWrite}
              onClearFilter={() => setListFilter(null)}
              onDraft={(id, value) => setDrafts((current) => ({ ...current, [id]: value }))}
              onAction={runAction}
              onOpen={openDrawer}
            />
          ) : null}
          {section === "cotacoes" ? (
            <QuotesView
              state={state}
              query={query}
              view={quoteView}
              onView={setQuoteView}
              onOpen={openDrawer}
              onCsv={downloadCsv}
              companyName={companyName}
              readyOnly={listFilter === "prontas"}
              companyId={companyFilter}
              project={projectFilter}
              onClearFilter={() => {
                setListFilter(null);
                setCompanyFilter(null);
                setProjectFilter(null);
              }}
            />
          ) : null}
          {section === "pedidos" ? (
            <OrdersView
              orders={state.orders}
              query={query}
              companyName={companyName}
              onOpen={openDrawer}
              pendingOnly={listFilter === "pendentes_pc"}
              blockedOnly={listFilter === "bloqueados"}
              onClearFilter={() => setListFilter(null)}
            />
          ) : null}
          {section === "alltrack" ? (
            <AlltrackView
              state={state}
              query={query}
              actionOnly={listFilter === "acao"}
              deadlinesOnly={listFilter === "prazos"}
              project={projectFilter}
              busy={busyId === "alltrack"}
              onRefresh={() => refreshAlltrack()}
              onImport={() => fileRef.current?.click()}
              onClearFilter={() => {
                setListFilter(null);
                setProjectFilter(null);
              }}
            />
          ) : null}
          {section === "historico" ? <HistoryView state={state} query={query} /> : null}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--sidebar)] px-1 py-1 lg:hidden">
          <div className="grid grid-cols-4 gap-0.5">
            {NAV.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goToSection(item.id)}
                  className={`rounded-lg px-0.5 py-2 text-center text-[10px] leading-4 ${
                    active ? "bg-[var(--surface-2)] text-white" : "text-[var(--muted)]"
                  }`}
                >
                  {item.short}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {notice ? (
        <div className="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm shadow-2xl lg:bottom-4">
          {notice}
        </div>
      ) : null}

      {usersOpen && state.viewer.role === "admin" ? <UsersPanel onClose={() => setUsersOpen(false)} /> : null}

      {drawer ? (
        <DetailDrawer
          state={state}
          target={drawer}
          tab={drawerTab}
          onTab={setDrawerTab}
          onClose={() => setDrawer(null)}
          companyName={companyName}
          onCsv={downloadCsv}
        />
      ) : null}
    </div>
  );
}

function Counter({
  label,
  value,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  tone: "amber" | "blue" | "rose";
  onClick: () => void;
}) {
  const color = tone === "amber" ? "text-[var(--amber)]" : tone === "rose" ? "text-[var(--rose)]" : "text-[var(--blue)]";
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left"
    >
      <span className="block text-[11px] text-[var(--muted)]">{label}</span>
      <span className={`mt-1 block text-xl font-semibold ${value > 0 ? color : "text-white"}`}>{value}</span>
    </button>
  );
}

function DecideView({
  state,
  query,
  drafts,
  busyId,
  companyName,
  precisaOnly,
  onClearFilter,
  onDraft,
  onAction,
  onOpen,
  onCsv,
}: {
  state: PanelState;
  query: string;
  drafts: Record<string, string>;
  busyId: string | null;
  companyName: (id: string | null) => string;
  precisaOnly: boolean;
  onClearFilter: () => void;
  onDraft: (id: string, value: string) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
  onOpen: (target: DrawerTarget) => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
}) {
  const approvals = state.approvals.filter(
    (item) => item.status === "pendente" && matchesQuery(`${item.supplier} ${item.recipient} ${item.project} ${item.costCenter} ${item.reason}`, query),
  );
  const ready = state.quotes.filter(
    (item) => item.readyForPc && matchesQuery(`${item.id} ${item.supplier} ${item.project} ${item.costCenter} ${item.itemSummary}`, query),
  );
  const blocked = state.orders.filter(
    (item) => item.status === "bloqueado" && matchesQuery(`${item.pcNumber} ${item.supplier} ${item.project} ${item.costCenter}`, query),
  );
  const doubts = state.doubts.filter(
    (item) =>
      item.status === "aberta" &&
      isOlderThan48h(item.openedAt) &&
      matchesQuery(`${item.supplier} ${item.project} ${item.costCenter} ${item.question}`, query),
  );

  return (
    <div className="space-y-6">
      <SectionTitle title="Para decidir" detail="O que exige ação hoje, em uma fila só." />
      {precisaOnly ? <FilterBanner label="Mostrando só o que precisa de você: aprovações pendentes e dúvidas há mais de 48 horas." onClear={onClearFilter} /> : null}
      <section className="space-y-3">
        <h3 className="text-sm font-medium text-[var(--muted)]">Aprovações pendentes</h3>
        {approvals.length === 0 ? <Empty text="Nenhuma aprovação pendente." /> : null}
        {approvals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            draft={drafts[approval.id] ?? approval.draftText}
            busy={busyId === approval.id}
            canWrite={state.viewer.canWrite}
            onDraft={onDraft}
            onAction={onAction}
            onOpen={() => onOpen({ kind: "approval", id: approval.id })}
          />
        ))}
      </section>
      {precisaOnly ? null : (
        <>
          <section className="space-y-3">
            <h3 className="text-sm font-medium text-[var(--muted)]">Prontos para PC</h3>
            <div className="grid gap-3 lg:grid-cols-2">
              {ready.map((quote) => (
                <QuoteCard key={quote.id} quote={quote} company={companyName(quote.companyId)} canWrite={state.viewer.canWrite} onOpen={() => onOpen({ kind: "quote", id: quote.id })} onCsv={onCsv} />
              ))}
            </div>
          </section>
          <section className="space-y-3">
            <h3 className="text-sm font-medium text-[var(--muted)]">Pedidos bloqueados</h3>
            <div className="grid gap-3 lg:grid-cols-2">
              {blocked.map((order) => (
                <OrderCard key={order.id} order={order} company={companyName(order.companyId)} onOpen={() => onOpen({ kind: "order", id: order.id })} />
              ))}
            </div>
          </section>
        </>
      )}
      <section id="duvidas" className="scroll-mt-4 space-y-3">
        <h3 className="text-sm font-medium text-[var(--muted)]">Dúvidas abertas há mais de 48 horas</h3>
        {doubts.map((doubt) => (
          <article key={doubt.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{doubt.supplier}</p>
              <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] text-[var(--rose)]">
                {Math.floor(hoursOpen(doubt.openedAt))} h
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {doubt.costCenter} · {doubt.project}
            </p>
            <p className="mt-2 text-sm leading-6">{doubt.question}</p>
            {state.viewer.canWrite ? (
              <textarea
                value={drafts[`doubt-${doubt.id}`] ?? ""}
                onChange={(event) => onDraft(`doubt-${doubt.id}`, event.target.value)}
                rows={3}
                placeholder="Resposta para a Bia"
                className="mt-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {doubt.quoteId ? (
                <button type="button" className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm" onClick={() => onOpen({ kind: "quote", id: doubt.quoteId! })}>
                  Abrir cotação
                </button>
              ) : null}
              {state.viewer.canWrite ? (
                <button
                  type="button"
                  className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-zinc-950"
                  onClick={() =>
                    onAction(
                      { type: "resolve_doubt", entityType: "doubt", entityId: doubt.id, answer: drafts[`doubt-${doubt.id}`] ?? "" },
                      doubt.id,
                    )
                  }
                >
                  Marcar resolvida
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

function FilterBanner({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
      <span className="text-[var(--muted)]">{label}</span>
      <button type="button" className="text-[var(--blue)]" onClick={onClear}>
        Limpar filtro
      </button>
    </div>
  );
}

function ApprovalsView({
  approvals,
  query,
  drafts,
  busyId,
  pendingOnly,
  canWrite,
  onClearFilter,
  onDraft,
  onAction,
  onOpen,
}: {
  approvals: Approval[];
  query: string;
  drafts: Record<string, string>;
  busyId: string | null;
  pendingOnly: boolean;
  canWrite: boolean;
  onClearFilter: () => void;
  onDraft: (id: string, value: string) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
  onOpen: (target: DrawerTarget) => void;
}) {
  const visible = approvals.filter(
    (item) =>
      (!pendingOnly || item.status === "pendente") &&
      matchesQuery(`${item.id} ${item.supplier} ${item.recipient} ${item.project} ${item.costCenter} ${item.reason} ${item.draftText}`, query),
  );
  return (
    <div className="space-y-3">
      <SectionTitle title="Aprovações" detail="Leia o card, ajuste o rascunho e decida em um clique." />
      {pendingOnly ? <FilterBanner label="Mostrando só aprovações pendentes." onClear={onClearFilter} /> : null}
      {visible.map((approval) => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          draft={drafts[approval.id] ?? approval.draftText}
          busy={busyId === approval.id}
          canWrite={canWrite}
          onDraft={onDraft}
          onAction={onAction}
          onOpen={() => onOpen({ kind: "approval", id: approval.id })}
        />
      ))}
    </div>
  );
}

function ApprovalCard({
  approval,
  draft,
  busy,
  canWrite,
  onDraft,
  onAction,
  onOpen,
}: {
  approval: Approval;
  draft: string;
  busy: boolean;
  canWrite: boolean;
  onDraft: (id: string, value: string) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string) => Promise<boolean>;
  onOpen: () => void;
}) {
  const pending = approval.status === "pendente";
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button type="button" className="text-left" onClick={onOpen}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted)]">{channelLabel(approval.channel)}</span>
            <span className="text-xs text-[var(--faint)]">{approval.id}</span>
            <span className="text-sm font-medium">{approvalCardTitle(approval)}</span>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">Para {approval.recipient}</p>
        </button>
        <StatusBadge status={approval.status} />
      </div>
      <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {approval.amountCents ? (
          <p>
            <span className="text-[var(--muted)]">Valor </span>
            {formatBRL(approval.amountCents)}
          </p>
        ) : null}
        <p>
          <span className="text-[var(--muted)]">Prazo </span>
          {approval.deadline}
        </p>
      </div>
      {approvalCardBody(approval, approvalCardTitle(approval)) ? (
        <p className="mt-3 text-sm leading-6">
          <span className="text-[var(--muted)]">Motivo. </span>
          {approvalCardBody(approval, approvalCardTitle(approval))}
        </p>
      ) : null}
      {isBlankField(approval.refuseConsequence) ? null : (
        <p className="mt-1 text-sm leading-6">
          <span className="text-[var(--muted)]">Se recusar. </span>
          {approval.refuseConsequence}
        </p>
      )}
      <label className="mt-3 block text-xs text-[var(--muted)]" htmlFor={`draft-${approval.id}`}>
        Rascunho
      </label>
      <textarea
        id={`draft-${approval.id}`}
        value={draft}
        disabled={!pending || busy || !canWrite}
        onChange={(event) => onDraft(approval.id, event.target.value)}
        rows={4}
        className="mt-1 w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm leading-6 text-white disabled:opacity-70"
      />
      {pending && canWrite ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-zinc-950 disabled:opacity-60"
            onClick={() => onAction({ type: "approve", entityType: "approval", entityId: approval.id, draftText: draft }, approval.id)}
          >
            Aprovar
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border border-rose-500/40 px-3 py-2 text-sm text-[var(--rose)] disabled:opacity-60"
            onClick={() => onAction({ type: "refuse", entityType: "approval", entityId: approval.id, draftText: draft }, approval.id)}
          >
            Recusar
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-60"
            onClick={() => onAction({ type: "save_edit", entityType: "approval", entityId: approval.id, draftText: draft }, approval.id)}
          >
            Salvar edição
          </button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[var(--muted)]">
          {approval.decisionBy} · {formatDateTime(approval.decisionAt)}
        </p>
      )}
    </article>
  );
}

function QuotesView({
  state,
  query,
  view,
  onView,
  onOpen,
  onCsv,
  companyName,
  readyOnly,
  companyId,
  project,
  onClearFilter,
}: {
  state: PanelState;
  query: string;
  view: QuoteView;
  onView: (view: QuoteView) => void;
  onOpen: (target: DrawerTarget) => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  companyName: (id: string | null) => string;
  readyOnly: boolean;
  companyId: string | null;
  project: string | null;
  onClearFilter: () => void;
}) {
  const quotes = state.quotes.filter(
    (quote) =>
      (!readyOnly || quote.readyForPc) &&
      (!companyId || quote.companyId === companyId) &&
      (!project || quote.project === project) &&
      matchesQuery(`${quote.id} ${quote.supplier} ${quote.project} ${quote.costCenter} ${quote.itemSummary} ${quote.items.map((item) => item.description).join(" ")}`, query),
  );
  const filterLabel = readyOnly
    ? "Mostrando só cotações prontas para PC."
    : companyId
      ? `Mostrando cotações de ${companyName(companyId)}.`
      : project
        ? `Mostrando cotações do projeto ${project}.`
        : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionTitle title="Cotações" detail="Agrupadas por fornecedor e empresa, com CC e projeto em cada linha." />
        <div className="flex rounded-lg border border-[var(--border)] p-1">
          <button
            type="button"
            className={`rounded-md px-3 py-1.5 text-sm ${view === "fornecedor" ? "bg-[var(--surface-2)]" : "text-[var(--muted)]"}`}
            onClick={() => onView("fornecedor")}
          >
            Fornecedor
          </button>
          <button
            type="button"
            className={`rounded-md px-3 py-1.5 text-sm ${view === "cards" ? "bg-[var(--surface-2)]" : "text-[var(--muted)]"}`}
            onClick={() => onView("cards")}
          >
            Cards agrupados
          </button>
          <button
            type="button"
            className={`rounded-md px-3 py-1.5 text-sm ${view === "tabela" ? "bg-[var(--surface-2)]" : "text-[var(--muted)]"}`}
            onClick={() => onView("tabela")}
          >
            Tabela
          </button>
        </div>
      </div>
      {filterLabel ? <FilterBanner label={filterLabel} onClear={onClearFilter} /> : null}

      {view === "fornecedor"
        ? supplierGroups(quotes, companyName).map((group) => (
            <section key={group.key} className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h3 className="text-sm font-semibold">
                {group.supplier} · {group.company}
              </h3>
              <ul className="space-y-2">
                {group.quotes.map((quote) => (
                  <li key={quote.id}>
                    <button type="button" className="w-full text-left" onClick={() => onOpen({ kind: "quote", id: quote.id })}>
                      <span className="text-sm">{quote.itemSummary}</span>
                      <span className="mt-1 block text-xs text-[var(--muted)]">
                        {quote.id} · {quote.costCenter} · {quote.project}
                      </span>
                      <FastenerBadge quote={quote} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        : view === "cards"
        ? state.companies.map((company) => {
            const companyQuotes = quotes.filter((quote) => quote.companyId === company.id);
            if (companyQuotes.length === 0) return null;
            return (
              <section key={company.id} className="space-y-3">
                <h3 className="text-sm font-semibold">{company.name}</h3>
                {STAGE_ORDER.map((stage) => {
                  const stageQuotes = companyQuotes.filter((quote) => quote.stage === stage);
                  if (stageQuotes.length === 0) return null;
                  return (
                    <div key={stage} className="space-y-2">
                      <p className="text-xs uppercase tracking-[0.12em] text-[var(--faint)]">{STAGE_LABEL[stage]}</p>
                      <div className="grid gap-3">
                        {stageQuotes.map((quote) => (
                          <QuoteCard
                            key={quote.id}
                            quote={quote}
                            company={company.name}
                            canWrite={state.viewer.canWrite}
                            onOpen={() => onOpen({ kind: "quote", id: quote.id })}
                            onCsv={onCsv}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </section>
            );
          })
        : (
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="min-w-[860px] w-full text-left text-sm">
              <thead className="bg-[var(--surface-2)] text-xs text-[var(--muted)]">
                <tr>
                  {["Empresa", "Etapa", "Fornecedor", "Projeto / CC", "Itens", "Total", "Próxima ação", "CSV"].map((column) => (
                    <th key={column} className="px-3 py-2 font-medium">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {quotes.map((quote) => (
                  <tr key={quote.id} className="border-t border-[var(--border)] hover:bg-[var(--surface)]">
                    <td className="px-3 py-2">{companyName(quote.companyId)}</td>
                    <td className="px-3 py-2 text-[var(--muted)]">{STAGE_LABEL[quote.stage]}</td>
                    <td className="px-3 py-2">
                      <button type="button" className="text-left" onClick={() => onOpen({ kind: "quote", id: quote.id })}>
                        {quote.supplier}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      {quote.project}
                      <span className="block text-xs text-[var(--muted)]">{quote.costCenter}</span>
                    </td>
                    <td className="px-3 py-2 text-[var(--muted)]">{quote.itemSummary}</td>
                    <td className="px-3 py-2">{quote.totalCents ? formatBRL(quote.totalCents) : "não informado"}</td>
                    <td className="px-3 py-2">{quote.nextAction}</td>
                    <td className="px-3 py-2">
                      {state.viewer.canWrite ? (
                        <button type="button" className="rounded-md border border-[var(--border)] px-2 py-1 text-xs" onClick={() => onCsv(quote.id, "pc")}>
                          CSV
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

function supplierGroups(
  quotes: Quote[],
  companyName: (id: string | null) => string,
): { key: string; supplier: string; company: string; quotes: Quote[] }[] {
  const groups = new Map<string, { key: string; supplier: string; company: string; quotes: Quote[] }>();
  for (const quote of quotes) {
    const company = companyName(quote.companyId);
    const key = `${quote.supplier}::${quote.companyId}`;
    const current = groups.get(key) ?? { key, supplier: quote.supplier, company, quotes: [] };
    current.quotes.push(quote);
    groups.set(key, current);
  }
  return [...groups.values()];
}

function FastenerBadge({ quote }: { quote: Quote }) {
  const validity = fastenerValidity(quote);
  if (!validity) return null;
  return (
    <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[11px] ${validity === "vencida" ? "bg-rose-500/10 text-[var(--rose)]" : "bg-emerald-500/10 text-[var(--ok)]"}`}>
      {validity === "vencida" ? "Vencida (>7 dias)" : "Válida"}
    </span>
  );
}

function QuoteCard({
  quote,
  company,
  canWrite,
  onOpen,
  onCsv,
}: {
  quote: Quote;
  company: string;
  canWrite: boolean;
  onOpen: () => void;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
}) {
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <button type="button" className="w-full text-left" onClick={onOpen}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{quote.supplier}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {quote.id} · {quote.costCenter} · {quote.project}
            </p>
          </div>
          <p className="text-sm font-semibold">{quote.totalCents ? formatBRL(quote.totalCents) : "não informado"}</p>
        </div>
        <p className="mt-3 text-sm leading-6 text-zinc-300">{quote.itemSummary}</p>
        <p className="mt-2 text-xs text-[var(--muted)]">{company}</p>
        <FastenerBadge quote={quote} />
        <p className="mt-2 text-sm">
          <span className="text-[var(--muted)]">Próxima ação. </span>
          {quote.nextAction}
        </p>
      </button>
      <div className="mt-3">
        {canWrite ? (
          <button type="button" className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm" onClick={() => onCsv(quote.id, "pc")}>
            CSV
          </button>
        ) : null}
      </div>
    </article>
  );
}

function OrdersView({
  orders,
  query,
  companyName,
  onOpen,
  pendingOnly,
  blockedOnly,
  onClearFilter,
}: {
  orders: PurchaseOrder[];
  query: string;
  companyName: (id: string | null) => string;
  onOpen: (target: DrawerTarget) => void;
  pendingOnly: boolean;
  blockedOnly: boolean;
  onClearFilter: () => void;
}) {
  const visible = orders.filter(
    (order) =>
      (!pendingOnly || order.status === "bloqueado" || order.status === "aguardando_emissao") &&
      (!blockedOnly || order.status === "bloqueado") &&
      matchesQuery(`${order.pcNumber} ${order.supplier} ${order.project} ${order.costCenter} ${order.itemSummary}`, query),
  );
  return (
    <div className="space-y-3">
      <SectionTitle title="Pedidos / PCs" detail="Bloqueios, emissões pendentes e pedidos já enviados." />
      {pendingOnly ? <FilterBanner label="Mostrando PCs bloqueados e pendentes de emissão." onClear={onClearFilter} /> : null}
      {blockedOnly ? <FilterBanner label="Mostrando só PCs bloqueados." onClear={onClearFilter} /> : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {visible.map((order) => (
          <OrderCard key={order.id} order={order} company={companyName(order.companyId)} onOpen={() => onOpen({ kind: "order", id: order.id })} />
        ))}
      </div>
    </div>
  );
}

function OrderCard({ order, company, onOpen }: { order: PurchaseOrder; company: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{order.pcNumber}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">{order.supplier}</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] ${
            order.status === "bloqueado" ? "bg-rose-500/10 text-[var(--rose)]" : "bg-zinc-800 text-zinc-200"
          }`}
        >
          {ORDER_STATUS_LABEL[order.status]}
        </span>
      </div>
      <p className="mt-3 text-sm">{order.itemSummary}</p>
      <p className="mt-1 text-xs text-[var(--muted)]">
        {company} · {order.costCenter} · {order.project}
      </p>
      <p className="mt-2 text-sm font-medium">{formatBRL(order.totalCents)}</p>
      {formatBlockReason(order.blockReason, order.updatedAt) ? (
        <p className="mt-2 text-sm text-[var(--rose)]">{formatBlockReason(order.blockReason, order.updatedAt)}</p>
      ) : null}
      <p className="mt-2 text-sm text-[var(--muted)]">{order.nextAction}</p>
    </button>
  );
}

function AlltrackView({
  state,
  query,
  actionOnly,
  deadlinesOnly,
  project,
  busy,
  onRefresh,
  onImport,
  onClearFilter,
}: {
  state: PanelState;
  query: string;
  actionOnly: boolean;
  deadlinesOnly: boolean;
  project: string | null;
  busy: boolean;
  onRefresh: () => void;
  onImport: () => void;
  onClearFilter: () => void;
}) {
  const items = state.alltrack.filter((item) => {
    if (actionOnly && !alltrackNeedsAction(item)) return false;
    if (project && item.project !== project) return false;
    if (deadlinesOnly) {
      const dates = datesInText(`${item.note} ${item.status}`);
      if (!dates.some((date) => isWithinDays(date, 7))) return false;
    }
    return matchesQuery(`${item.code} ${item.description} ${item.company} ${item.project} ${item.supplier} ${item.status}`, query);
  });
  const approvalDeadlines = deadlinesOnly
    ? state.approvals.filter((approval) => {
        if (approval.status !== "pendente") return false;
        const date = parseBrDate(approval.deadline);
        return date != null && isWithinDays(date, 7);
      })
    : [];
  return (
    <div className="space-y-3">
      <SectionTitle title="Alltrack" detail="Acompanhamento das compras em andamento." />
      {!state.integrations.alltrackConfigured ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
          <span className="text-[var(--muted)]">Alltrack ainda sem token. Os itens atuais continuam visíveis.</span>
          {state.viewer.canWrite ? (
            <button type="button" className="text-[var(--blue)]" disabled={busy} onClick={onRefresh}>
              Atualizar Alltrack
            </button>
          ) : null}
        </div>
      ) : state.viewer.canWrite ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm" disabled={busy} onClick={onRefresh}>
            Atualizar Alltrack
          </button>
          <button type="button" className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm" onClick={onImport}>
            Importar snapshot JSON
          </button>
        </div>
      ) : null}
      {actionOnly ? <FilterBanner label="Mostrando itens sem fornecedor ou sem ação." onClear={onClearFilter} /> : null}
      {deadlinesOnly ? <FilterBanner label="Mostrando prazos e entregas dos próximos 7 dias." onClear={onClearFilter} /> : null}
      {project ? <FilterBanner label={`Mostrando itens do projeto ${project}.`} onClear={onClearFilter} /> : null}
      {deadlinesOnly && approvalDeadlines.length > 0 ? (
        <ul className="space-y-2">
          {approvalDeadlines.map((approval) => (
            <li key={approval.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
              {approvalCardTitle(approval)} · {approval.id} · prazo {approval.deadline}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
        <table className="min-w-[760px] w-full text-left text-sm">
          <thead className="bg-[var(--surface-2)] text-xs text-[var(--muted)]">
            <tr>
              {["Código", "Descrição", "Empresa", "Fornecedor", "Status", "Nota"].map((column) => (
                <th key={column} className="px-3 py-2 font-medium">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t border-[var(--border)]">
                <td className="px-3 py-2">{item.code}</td>
                <td className="px-3 py-2">{item.description}</td>
                <td className="px-3 py-2">{item.company}</td>
                <td className="px-3 py-2">{item.supplier}</td>
                <td className="px-3 py-2">{item.status}</td>
                <td className="px-3 py-2 text-[var(--muted)]">{item.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HistoryView({ state, query }: { state: PanelState; query: string }) {
  const events = state.history.filter((event) => matchesQuery(`${event.entityId} ${event.action} ${event.actorName} ${event.detail} ${event.finalText ?? ""}`, query));
  return (
    <div className="space-y-3">
      <SectionTitle title="Histórico" detail="Quem decidiu, quando e com qual texto." />
      <ol className="space-y-2">
        {events.map((event) => (
          <li key={event.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                {event.entityId} · {event.action}
              </p>
              <p className="text-xs text-[var(--muted)]">{formatDateTime(event.createdAt)}</p>
            </div>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {event.actorName} — {event.detail}
            </p>
            {event.finalText ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{event.finalText}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function DetailDrawer({
  state,
  target,
  tab,
  onTab,
  onClose,
  companyName,
  onCsv,
}: {
  state: PanelState;
  target: DrawerTarget;
  tab: DrawerTab;
  onTab: (tab: DrawerTab) => void;
  onClose: () => void;
  companyName: (id: string | null) => string;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
}) {
  const approval = target.kind === "approval" ? state.approvals.find((item) => item.id === target.id) : undefined;
  const order = target.kind === "order" ? state.orders.find((item) => item.id === target.id) : undefined;
  const quoteId = target.kind === "quote" ? target.id : approval?.quoteId ?? order?.quoteId ?? null;
  const quote = quoteId ? state.quotes.find((item) => item.id === quoteId) : undefined;
  const history = state.history.filter((event) => event.entityId === target.id || (quoteId != null && event.entityId === quoteId));
  const [preview, setPreview] = useState<string>("");

  useEffect(() => {
    if (!quoteId || tab !== "arquivos") return;
    fetch(`/api/csv/preview?quoteId=${encodeURIComponent(quoteId)}&kind=pc`)
      .then((response) => response.json())
      .then((data: { preview?: string }) => setPreview(data.preview ?? ""))
      .catch(() => setPreview(""));
  }, [quoteId, tab]);

  const title = approval ? approvalCardTitle(approval) : order?.pcNumber ?? quote?.supplier ?? target.id;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label="Fechar detalhe" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-5xl flex-col border-l border-[var(--border)] bg-[var(--sidebar)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-4">
          <div>
            <p className="text-xs text-[var(--muted)]">{quote?.id ?? approval?.id ?? order?.id}</p>
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {companyName(quote?.companyId ?? order?.companyId ?? approval?.companyId ?? null)}
              {quote ? ` · ${quote.costCenter}` : ""}
            </p>
          </div>
          <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-sm" onClick={onClose}>
            Fechar
          </button>
        </div>
        <div className="flex flex-wrap gap-1 border-b border-[var(--border)] px-3 py-2">
          {(
            [
              ["resumo", "Resumo & Itens"],
              ["comparativo", "Comparativo"],
              ["arquivos", "Arquivos & CSV"],
              ["historico", "Histórico"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onTab(id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${tab === id ? "bg-[var(--surface-2)]" : "text-[var(--muted)]"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="panel-scroll flex-1 overflow-auto p-4">
          {tab === "resumo" ? (
            <div className="space-y-4">
              {approval || quote ? (
                <BudgetImpactCard
                  state={state}
                  project={approval?.project ?? quote?.project ?? null}
                  costCenter={approval?.costCenter ?? quote?.costCenter ?? null}
                  thisPurchaseCents={approval?.amountCents ?? quote?.totalCents ?? 0}
                  quoteId={quote?.id}
                  approvalId={approval?.id}
                />
              ) : null}
              {approval ? (
                <div className="space-y-2 text-sm leading-6">
                  {approvalCardBody(approval, approvalCardTitle(approval)) ? (
                    <p>{approvalCardBody(approval, approvalCardTitle(approval))}</p>
                  ) : null}
                  {isBlankField(approval.refuseConsequence) ? null : (
                    <p className="text-[var(--muted)]">Se recusar: {approval.refuseConsequence}</p>
                  )}
                  <p className="whitespace-pre-wrap">{approval.finalText ?? approval.draftText}</p>
                </div>
              ) : null}
              {order ? (
                <div className="space-y-2 text-sm">
                  <p>{order.itemSummary}</p>
                  <p>{formatBRL(order.totalCents)}</p>
                  {formatBlockReason(order.blockReason, order.updatedAt) ? (
                    <p className="text-[var(--rose)]">{formatBlockReason(order.blockReason, order.updatedAt)}</p>
                  ) : null}
                </div>
              ) : null}
              {quote ? (
                <>
                  <p className="text-sm leading-6 text-zinc-300">{quote.budgetSummary}</p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[var(--surface-2)] text-xs text-[var(--muted)]">
                        <tr>
                          {["Item", "Qtd", "Protheus", "SB1", "Total"].map((column) => (
                            <th key={column} className="px-2 py-2 font-medium">
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {quote.items.map((item) => (
                          <tr key={item.id} className="border-t border-[var(--border)]">
                            <td className="px-2 py-2">{item.description}</td>
                            <td className="px-2 py-2">
                              {item.qty} {item.unit}
                            </td>
                            <td className="px-2 py-2">{item.protheusCode ?? <Gap />}</td>
                            <td className="px-2 py-2">{item.sb1Code ?? <Gap />}</td>
                            <td className="px-2 py-2">{item.totalCents == null ? <Gap /> : formatBRL(item.totalCents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    CC {quote.costCenter} · {quote.project}
                  </p>
                </>
              ) : (
                <p className="text-sm text-[var(--muted)]">Sem cotação vinculada.</p>
              )}
            </div>
          ) : null}

          {tab === "comparativo" ? (
            quote && quote.comparisons.length > 0 ? (
              <>
              <div className="space-y-3 md:hidden">
                {quote.comparisons.map((row) => (
                  <article key={row.id} className="rounded-lg border border-[var(--border)] p-3">
                    <p className="text-sm font-medium">{row.supplier}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                      {(
                        [
                          ["Total", row.total],
                          ["Frete", row.freight],
                          ["Prazo", row.leadTime],
                          ["Pagamento", row.payment],
                          ["IPI", row.ipi],
                          ["Validade", row.validity],
                          ["Marca", row.brand],
                        ] as const
                      ).map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-[11px] text-[var(--muted)]">{label}</dt>
                          <dd className="mt-0.5">{missingField(value) ? <Gap /> : value}</dd>
                        </div>
                      ))}
                    </dl>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto rounded-lg border border-[var(--border)] md:block">
                <table className="min-w-[720px] w-full text-left text-sm">
                  <thead className="bg-[var(--surface-2)] text-xs text-[var(--muted)]">
                    <tr>
                      {["Fornecedor", "Total", "Frete", "Prazo", "Pagamento", "IPI", "Validade", "Marca"].map((column) => (
                        <th key={column} className="px-2 py-2 font-medium">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {quote.comparisons.map((row) => (
                      <tr key={row.id} className="border-t border-[var(--border)]">
                        <td className="whitespace-nowrap px-2 py-2">{row.supplier}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.total) ? <Gap /> : row.total}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.freight) ? <Gap /> : row.freight}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.leadTime) ? <Gap /> : row.leadTime}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.payment) ? <Gap /> : row.payment}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.ipi) ? <Gap /> : row.ipi}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.validity) ? <Gap /> : row.validity}</td>
                        <td className="whitespace-nowrap px-2 py-2">{missingField(row.brand) ? <Gap /> : row.brand}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            ) : (
              <p className="text-sm text-[var(--muted)]">Não há comparativo para este card.</p>
            )
          ) : null}

          {tab === "arquivos" ? (
            <div className="space-y-3">
              {quote ? (
                <>
                  <p className="text-sm leading-6 text-zinc-300">{quote.budgetSummary}</p>
                  {state.viewer.canWrite ? (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-zinc-950" onClick={() => onCsv(quote.id, "pc")}>
                        Baixar CSV do PC
                      </button>
                      <button type="button" className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm" onClick={() => onCsv(quote.id, "cadastro")}>
                        Baixar CSV de cadastro
                      </button>
                    </div>
                  ) : null}
                  <pre className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-5 text-zinc-300">{preview || "Montando preview…"}</pre>
                </>
              ) : (
                <p className="text-sm text-[var(--muted)]">Sem arquivos para este card.</p>
              )}
            </div>
          ) : null}

          {tab === "historico" ? (
            <ol className="space-y-2">
              {history.length === 0 ? <Empty text="Ainda não há histórico neste card." /> : null}
              {history.map((event) => (
                <li key={event.id} className="rounded-lg border border-[var(--border)] p-3">
                  <p className="text-sm">{event.detail}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {event.actorName} · {formatDateTime(event.createdAt)}
                  </p>
                  {event.finalText ? <p className="mt-2 whitespace-pre-wrap text-sm">{event.finalText}</p> : null}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function StatusBadge({ status }: { status: Approval["status"] }) {
  const tone =
    status === "aprovado"
      ? "border-emerald-500/30 bg-emerald-500/10 text-[var(--ok)]"
      : status === "recusado"
        ? "border-rose-500/30 bg-rose-500/10 text-[var(--rose)]"
        : "border-amber-500/30 bg-amber-500/10 text-[var(--amber)]";
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] ${tone}`}>{STATUS_LABEL[status]}</span>;
}

function Gap() {
  return <span className="inline-flex whitespace-nowrap rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-[var(--amber)]">não informado</span>;
}

function SectionTitle({ title, detail }: { title: string; detail: string }) {
  return (
    <div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">{detail}</p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-sm text-[var(--muted)]">{text}</p>;
}
