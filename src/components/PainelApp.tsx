"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BudgetImpactCard } from "@/components/BudgetImpact";
import { ExpandText } from "@/components/ExpandText";
import { HomeView, type DrawerTarget, type HomeTarget } from "@/components/HomeView";
import { QuotesBoard } from "@/components/QuotesBoard";
import { IndicadoresView } from "@/components/IndicadoresView";
import { UsersPanel } from "@/components/UsersPanel";
import { Badge, Button, CompanyDot, Empty, Segmented } from "@/components/ui";
import { formatBRL, formatDateTime } from "@/lib/format";
import { cleanHistoryDetail, formatDay, humanSummary, publicLabel, relativeAndAbsolute } from "@/lib/copy";
import { alltrackNeedsAction } from "@/lib/home";
import { blockedOrders, todayKpis } from "@/lib/inbox";
import { quotesNeedYou, stampFromState } from "@/lib/quotes-view";
import { useNow } from "@/lib/use-now";
import { matchesQuery, searchPanel, type SearchHit } from "@/lib/search";
import {
  ORDER_STATUS_LABEL,
  approvalCardBody,
  approvalCardTitle,
  displayText,
  formatBlockReason,
  type PanelState,
  type PurchaseOrder,
} from "@/lib/types";

type Section = "hoje" | "depende" | "cotacoes" | "pedidos" | "alltrack" | "historico" | "indicadores";
type DrawerTab = "resumo" | "comparativo" | "arquivos" | "historico";
type ListFilter = "prontas" | "aguardando" | "bloqueados" | null;

const NAV: { id: Section; label: string; group: "operacao" | "monitor" }[] = [
  { id: "hoje", label: "Início", group: "operacao" },
  { id: "depende", label: "Depende de você", group: "operacao" },
  { id: "cotacoes", label: "Cotações", group: "operacao" },
  { id: "pedidos", label: "PCs", group: "operacao" },
  { id: "historico", label: "Resolvidos", group: "operacao" },
  { id: "alltrack", label: "Alltrack", group: "monitor" },
  { id: "indicadores", label: "Indicadores", group: "monitor" },
];

export function PainelApp() {
  const [state, setState] = useState<PanelState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("hoje");
  const [listFilter, setListFilter] = useState<ListFilter>(null);
  const [companyFilter, setCompanyFilter] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("resumo");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [usersOpen, setUsersOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const now = useNow();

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
      if (document.visibilityState === "visible") load().catch(() => undefined);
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
        setSettingsOpen(false);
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
    if (target.kind === "prontos") {
      setSection("cotacoes");
      setListFilter(null);
      return;
    }
    if (target.kind === "aguardando") {
      setSection("cotacoes");
      setListFilter("aguardando");
      return;
    }
    if (target.kind === "bloqueados" || target.kind === "pedidos") {
      setSection("pedidos");
      setListFilter("bloqueados");
      return;
    }
    if (target.kind === "historico") {
      setSection("historico");
      return;
    }
    if (target.kind === "aprovacoes" || target.kind === "pendencias") {
      setSection("depende");
      return;
    }
    setSection("hoje");
  }

  function openHit(hit: SearchHit) {
    setQuery("");
    setSearchOpen(false);
    if (hit.approvalId) {
      goToSection("hoje");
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
        <div className="max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6">
          <h1 className="text-lg font-semibold">Painel Compras</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-[var(--muted)]">Carregando o painel…</main>
    );
  }

  const companyName = (id: string | null) => state.companies.find((company) => company.id === id)?.name ?? "";
  const stamp = stampFromState(state, now);
  const kpis = todayKpis(state, stamp);
  const sources = sourcePills(state, stamp);
  const paused = Boolean(state.kpiSnapshot?.travaEnvioCotacoes?.ativa) || (now != null && now < new Date(2027, 0, 4));
  const nextSync = nextSyncClock(state.sync.lastSyncAt);

  return (
    <div className="flex h-screen flex-col overflow-hidden text-[var(--text)]">
      <header className="z-20 shrink-0 border-b border-[var(--border)] bg-[rgb(11_10_16_/_0.9)] px-3 py-2 backdrop-blur sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-2 text-[14px] font-semibold tracking-[0.14em]">PAINEL COMPRAS</p>
          {sources.map((source) => (
            <StatusPill key={source.label} label={source.label} ok={source.ok} warn={source.warn} detail={source.detail} />
          ))}
          <span className="ml-auto text-[14px] tabular-nums text-[var(--muted)]">
            {now ? clock(now.toISOString()) : "—"} · dados {clock(state.sync.lastSyncAt)}
            {nextSync ? ` · próx. ${nextSync}` : ""}
          </span>
          {paused ? (
            <span className="rounded-md bg-[var(--amber-bg)] px-2 py-1 text-[13px] text-[var(--amber)]">Pausa geral</span>
          ) : null}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Buscar"
              className="min-h-10 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[14px] placeholder:text-[var(--faint)]"
              aria-label="Busca global"
            />
            <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 text-[12px] text-[var(--faint)] sm:inline">Ctrl+K</span>
            {searchOpen && query.trim() ? (
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg">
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
          <div className="relative">
            <Button onClick={() => setSettingsOpen((open) => !open)} aria-expanded={settingsOpen}>
              Configurações
            </Button>
            {settingsOpen ? (
              <div className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg">
                {state.viewer.canWrite ? (
                  <>
                    <button type="button" className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-[var(--surface-2)]" onClick={() => { setSettingsOpen(false); void refreshAlltrack(); }}>
                      Atualizar Alltrack
                    </button>
                    <button type="button" className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-[var(--surface-2)]" onClick={() => { setSettingsOpen(false); fileRef.current?.click(); }}>
                      Importar snapshot JSON
                    </button>
                  </>
                ) : null}
                {state.viewer.role === "admin" ? (
                  <button type="button" className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-[var(--surface-2)]" onClick={() => { setSettingsOpen(false); setUsersOpen(true); }}>
                    Usuários
                  </button>
                ) : null}
                <button type="button" className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-[var(--surface-2)]" onClick={() => { setSettingsOpen(false); setSection("indicadores"); }}>
                  Indicadores
                </button>
                <button
                  type="button"
                  className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-[var(--surface-2)]"
                  onClick={() => {
                    void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                      window.location.href = "/login";
                    });
                  }}
                >
                  Sair
                </button>
              </div>
            ) : null}
          </div>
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
        </div>
        {attentionText(state, stamp) ? (
          <div className="mt-2 rounded-lg border border-[var(--rose)]/50 border-l-4 border-l-[var(--rose)] bg-[rgb(63_21_32_/_0.55)] px-3 py-2 text-[14px]">
            <p className="font-semibold text-[var(--rose)]">Atenção</p>
            <p className="text-[var(--muted)]">{attentionText(state, stamp)}</p>
          </div>
        ) : null}
        <nav className="mt-2 hidden gap-3 overflow-x-auto pb-1 text-[14px] lg:flex">
          <span className="shrink-0 self-center text-[14px] uppercase tracking-[0.12em] text-[var(--faint)]">Operação</span>
          {NAV.filter((item) => item.group === "operacao").map((item) => (
            <TabButton key={item.id} item={item} active={section === item.id} count={tabCount(item.id, state, kpis, stamp)} onClick={() => goToSection(item.id)} />
          ))}
          <span className="shrink-0 self-center text-[14px] uppercase tracking-[0.12em] text-[var(--faint)]">Monitoramento</span>
          {NAV.filter((item) => item.group === "monitor").map((item) => (
            <TabButton key={item.id} item={item} active={section === item.id} count={tabCount(item.id, state, kpis, stamp)} onClick={() => goToSection(item.id)} />
          ))}
        </nav>
      </header>

        <main className="panel-scroll min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4 pb-20 sm:px-5 lg:pb-5">
          {section === "hoje" || section === "depende" ? (
            <HomeView
              state={state}
              drafts={drafts}
              busyId={busyId}
              mode={section === "depende" ? "depende" : "inicio"}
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
              }}
            />
          ) : null}
          {section === "cotacoes" ? (
            <QuotesBoard
              key={`${listFilter ?? "none"}-${projectFilter ?? ""}-${companyFilter ?? ""}`}
              state={state}
              query={query}
              companyName={companyName}
              readyOnly={listFilter === "prontas"}
              waitingOnly={listFilter === "aguardando"}
              companyId={companyFilter}
              project={projectFilter}
              busyId={busyId}
              onAction={runAction}
              onOpen={openDrawer}
              onCsv={downloadCsv}
              onClearFilter={() => {
                setListFilter(null);
                setCompanyFilter(null);
                setProjectFilter(null);
              }}
            />
          ) : null}
          {section === "pedidos" ? (
            <OrdersView orders={state.orders} query={query} companyName={companyName} onOpen={openDrawer} blockedOnly={listFilter === "bloqueados"} onClearFilter={() => setListFilter(null)} />
          ) : null}
          {section === "alltrack" ? <AlltrackView state={state} query={query} /> : null}
          {section === "historico" ? <HistoryView state={state} query={query} /> : null}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[rgb(11_10_16_/_0.94)] px-1 py-1 lg:hidden">
          <div className="grid grid-cols-5 gap-1">
            {NAV.filter((item) => item.id !== "historico" && item.group === "operacao").map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goToSection(item.id)}
                className={`min-h-10 rounded-md px-1 py-2 text-center text-[14px] leading-4 ${section === item.id ? "bg-[var(--amber)] font-medium text-[#1a1204]" : "text-[var(--muted)]"}`}
              >
                {item.id === "depende" ? "Depende" : item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className={`min-h-10 rounded-md px-1 py-2 text-center text-[14px] leading-4 ${section === "alltrack" || section === "indicadores" || section === "historico" ? "bg-[var(--amber)] font-medium text-[#1a1204]" : "text-[var(--muted)]"}`}
            >
              Mais
            </button>
          </div>
          {menuOpen ? (
            <div className="mt-1 grid grid-cols-3 gap-1 px-1 pb-1">
              <button type="button" className="min-h-10 rounded-md bg-[var(--surface-2)] text-[14px]" onClick={() => goToSection("historico")}>Resolvidos</button>
              <button type="button" className="min-h-10 rounded-md bg-[var(--surface-2)] text-[14px]" onClick={() => goToSection("alltrack")}>Alltrack</button>
              <button type="button" className="min-h-10 rounded-md bg-[var(--surface-2)] text-[14px]" onClick={() => goToSection("indicadores")}>Indicadores</button>
            </div>
          ) : null}
        </nav>

      {notice ? (
        <div className="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm shadow-lg lg:bottom-4">{notice}</div>
      ) : null}

      {usersOpen && state.viewer.role === "admin" ? <UsersPanel onClose={() => setUsersOpen(false)} /> : null}

      {drawer ? (
        <DetailDrawer state={state} target={drawer} tab={drawerTab} onTab={setDrawerTab} onClose={() => setDrawer(null)} companyName={companyName} onCsv={downloadCsv} drafts={drafts} onDraft={(id, value) => setDrafts((current) => ({ ...current, [id]: value }))} onAction={runAction} busyId={busyId} />
      ) : null}
    </div>
  );
}

function cleanCode(value: string): string {
  return value.replace(/["“”]/g, "").replace(/\*+/g, " ").replace(/\s{2,}/g, " ").trim() || value;
}

function cleanAlltrackText(value: string): string {
  return cleanCode(value);
}

function clock(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function attentionText(state: PanelState, now: Date): string | null {
  const notes: string[] = [];
  if (!state.sync.lastSyncAt) notes.push("Ainda não há sincronização. Os dados podem estar velhos.");
  else if (now.getTime() - new Date(state.sync.lastSyncAt).getTime() > 2 * 86_400_000) {
    notes.push("A sincronização atrasou. Os dados podem estar velhos.");
  }
  return notes.length ? notes.join(" ") : null;
}

function tabCount(id: Section, state: PanelState, kpis: ReturnType<typeof todayKpis>, stamp: Date): number | null {
  if (id === "hoje") return kpis.inbox.filter((item) => item.late || item.kind === "aprovar" || item.kind === "responder").length || kpis.inbox.length;
  if (id === "depende") return kpis.inbox.length;
  if (id === "cotacoes") return quotesNeedYou(state, stamp).length;
  if (id === "pedidos") return blockedOrders(state).length;
  return null;
}

function StatusPill({ label, ok, warn, detail }: { label: string; ok: boolean; warn?: boolean; detail: string }) {
  const color = ok ? "bg-[var(--ok)]" : warn ? "bg-[var(--amber)]" : "bg-[var(--rose)]";
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[13px]">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
      <span className="text-[var(--faint)]">{detail}</span>
    </span>
  );
}

function latestIso(values: Array<string | null | undefined>): string | null {
  const stamps = values
    .map((value) => (value ? new Date(value).getTime() : NaN))
    .filter((value) => Number.isFinite(value));
  if (stamps.length === 0) return null;
  return new Date(Math.max(...stamps)).toISOString();
}

function sourceHealth(iso: string | null, now: Date): { ok: boolean; warn: boolean; detail: string } {
  if (!iso) return { ok: false, warn: true, detail: "sem leitura" };
  const age = now.getTime() - new Date(iso).getTime();
  return {
    ok: age <= 24 * 86_400_000,
    warn: age > 24 * 86_400_000 && age <= 3 * 86_400_000,
    detail: clock(iso),
  };
}

function sourcePills(state: PanelState, now: Date) {
  const whatsapp = latestIso([
    ...state.approvals.filter((item) => item.channel === "whatsapp").map((item) => item.updatedAt),
    ...state.history.filter((event) => /whatsapp/i.test(`${event.action} ${event.detail}`)).map((event) => event.createdAt),
  ]);
  const outlook = latestIso([
    ...state.approvals.filter((item) => item.channel === "email").map((item) => item.updatedAt),
    ...state.history.filter((event) => /email|outlook/i.test(`${event.action} ${event.detail}`)).map((event) => event.createdAt),
  ]);
  const orders = latestIso(state.orders.map((item) => item.updatedAt));
  const alltrack = latestIso(state.alltrack.map((item) => item.updatedAt));
  return [
    { label: "WhatsApp", ...sourceHealth(whatsapp, now) },
    { label: "Outlook", ...sourceHealth(outlook, now) },
    { label: "SC7", ...sourceHealth(orders, now) },
    { label: "SE2", ...sourceHealth(orders, now) },
    { label: "Alltrack", ...sourceHealth(alltrack ?? state.sync.lastSyncAt, now) },
  ];
}

function nextSyncClock(lastSyncAt: string | null): string | null {
  if (!lastSyncAt) return null;
  const next = new Date(new Date(lastSyncAt).getTime() + 30 * 60_000);
  if (Number.isNaN(next.getTime())) return null;
  return clock(next.toISOString());
}

function TabButton({
  item,
  active,
  count,
  onClick,
}: {
  item: { id: Section; label: string };
  active: boolean;
  count: number | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-10 shrink-0 border-b-2 px-1 ${active ? "border-[var(--amber)] font-medium text-[var(--text)]" : "border-transparent text-[var(--muted)]"}`}
    >
      {item.label}
      {count ? <span className="ml-1 tabular-nums text-[var(--faint)]">{count}</span> : null}
    </button>
  );
}

function OrdersView({
  orders,
  query,
  companyName,
  onOpen,
  blockedOnly,
  onClearFilter,
}: {
  orders: PurchaseOrder[];
  query: string;
  companyName: (id: string | null) => string;
  onOpen: (target: DrawerTarget) => void;
  blockedOnly: boolean;
  onClearFilter: () => void;
}) {
  const [view, setView] = useState<"abertos" | "emitidos">(blockedOnly ? "abertos" : "abertos");
  const visible = orders.filter((order) => {
    if (blockedOnly && order.status !== "bloqueado") return false;
    if (!blockedOnly && view === "abertos" && order.status === "emitido") return false;
    if (!blockedOnly && view === "emitidos" && order.status !== "emitido") return false;
    return matchesQuery(`${order.pcNumber} ${order.supplier} ${order.project} ${order.costCenter} ${order.itemSummary}`, query);
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">PCs</h2>
          <p className="mt-0.5 text-[15px] text-[var(--muted)]">Bloqueios, emissões e pedidos já enviados.</p>
        </div>
        <Segmented
          value={blockedOnly ? "abertos" : view}
          onChange={setView}
          options={[
            { id: "abertos", label: "Em aberto" },
            { id: "emitidos", label: "Emitidos" },
          ]}
        />
      </div>
      {blockedOnly ? (
        <button type="button" className="text-[13px] text-[var(--muted)] underline-offset-2 hover:underline" onClick={onClearFilter}>
          Limpar filtro de bloqueados
        </button>
      ) : null}
      {visible.length === 0 ? (
        <Empty title="Nenhum pedido nesta visão" detail="Os PCs sincronizados aparecem aqui." />
      ) : (
        <div className="cmd-card overflow-hidden">
          <table className="hidden w-full text-left text-[14px] md:table">
            <thead className="bg-[var(--surface-2)] text-[13px] uppercase tracking-wide text-[var(--muted)]">
              <tr>
                {["PC", "Fornecedor", "Empresa", "Projeto", "Valor", "Status"].map((column) => (
                  <th key={column} className="px-3 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((order) => (
                <tr key={order.id} className="cursor-pointer border-t border-[var(--border)] hover:bg-[var(--surface-2)]" onClick={() => onOpen({ kind: "order", id: order.id })}>
                  <td className="px-3 py-2 font-medium">{order.pcNumber}</td>
                  <td className="wrap-any px-3 py-2">{publicLabel(order.supplier, "Fornecedor")}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex max-w-full items-center gap-1.5">
                      <CompanyDot name={companyName(order.companyId)} />
                      <span>{companyName(order.companyId)}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2">{displayText(order.project) ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{order.totalCents > 0 ? formatBRL(order.totalCents) : "—"}</td>
                  <td className="px-3 py-2">
                    <Badge tone={order.status === "bloqueado" ? "danger" : order.status === "emitido" ? "ok" : "neutral"}>{order.status === "aguardando_emissao" ? "A emitir" : ORDER_STATUS_LABEL[order.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-2 p-2 md:hidden">
            {visible.map((order) => (
              <button key={order.id} type="button" className="w-full rounded-md border border-[var(--border)] p-3 text-left" onClick={() => onOpen({ kind: "order", id: order.id })}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[15px] font-medium">{order.pcNumber}</p>
                  <Badge tone={order.status === "bloqueado" ? "danger" : order.status === "emitido" ? "ok" : "neutral"}>{ORDER_STATUS_LABEL[order.status]}</Badge>
                </div>
                <p className="wrap-any text-[14px] text-[var(--muted)]">{publicLabel(order.supplier, "Fornecedor")}</p>
                {order.totalCents > 0 ? <p className="mt-1 text-[14px] tabular-nums">{formatBRL(order.totalCents)}</p> : null}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AlltrackView({ state, query }: { state: PanelState; query: string }) {
  const [view, setView] = useState<"acao" | "andamento" | "todos">("acao");
  const [page, setPage] = useState(0);
  const pageSize = 40;
  const filtered = state.alltrack.filter((item) => {
    if (view === "acao" && !alltrackNeedsAction(item) && displayText(item.supplier)) return false;
    if (view === "andamento" && /entregue|pedido realizado/i.test(item.status)) return false;
    return matchesQuery(`${item.code} ${item.description} ${item.company} ${item.project} ${item.supplier} ${item.status}`, query);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const items = filtered.slice(page * pageSize, page * pageSize + pageSize);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Alltrack</h2>
          <p className="mt-0.5 text-[15px] text-[var(--muted)]">{filtered.length} itens nesta visão.</p>
        </div>
        <Segmented
          value={view}
          onChange={(next) => {
            setView(next);
            setPage(0);
          }}
          options={[
            { id: "acao", label: "Precisa de ação" },
            { id: "andamento", label: "Em andamento" },
            { id: "todos", label: "Todos" },
          ]}
        />
      </div>
      {filtered.length === 0 ? (
        <Empty title="Nenhum item do Alltrack" detail="Os itens sincronizados aparecem nesta tabela." />
      ) : (
        <div className="cmd-card overflow-hidden">
          <table className="hidden w-full text-left text-[14px] md:table">
            <thead className="bg-[var(--surface-2)] text-[13px] uppercase tracking-wide text-[var(--muted)]">
              <tr>
                {["Código", "Descrição", "Empresa", "Fornecedor", "Status"].map((column) => (
                  <th key={column} className="px-3 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-[var(--border)]">
                  <td className="wrap-any px-3 py-2 font-medium">{cleanCode(item.code)}</td>
                  <td className="wrap-any px-3 py-2">{cleanAlltrackText(item.description)}</td>
                  <td className="px-3 py-2">{item.company}</td>
                  <td className="wrap-any px-3 py-2">{publicLabel(item.supplier, "Sem fornecedor")}</td>
                  <td className="px-3 py-2">
                    <Badge tone={alltrackNeedsAction(item) || !displayText(item.supplier) ? "warn" : "neutral"}>{displayText(item.status) ?? "Sem status"}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-2 p-2 md:hidden">
            {items.map((item) => (
              <article key={item.id} className="rounded-md border border-[var(--border)] p-3">
                <p className="wrap-any text-[15px] font-medium">{cleanAlltrackText(item.description)}</p>
                <p className="text-[14px] text-[var(--muted)]">
                  {cleanCode(item.code)} · {publicLabel(item.supplier, "Sem fornecedor")}
                </p>
              </article>
            ))}
          </div>
          {pages > 1 ? (
            <div className="flex items-center justify-between border-t border-[var(--border)] px-3 py-2 text-[13px]">
              <button type="button" className="text-[var(--muted)] disabled:opacity-40" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
                Anterior
              </button>
              <span className="text-[var(--muted)]">
                {page + 1} / {pages}
              </span>
              <button type="button" className="text-[var(--muted)] disabled:opacity-40" disabled={page + 1 >= pages} onClick={() => setPage((value) => value + 1)}>
                Próxima
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function HistoryView({ state, query }: { state: PanelState; query: string }) {
  const events = state.history
    .filter((event) => !/sem resposta|social com|@lid|varredura completa|organização caixa|painel_sync|eventos pc casados|comprador · alltrack api/i.test(event.detail))
    .filter((event) => matchesQuery(`${event.action} ${event.actorName} ${event.detail} ${event.finalText ?? ""}`, query))
    .filter((event, index, list) => index === 0 || cleanHistoryDetail(event.detail) !== cleanHistoryDetail(list[index - 1].detail));
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Resolvidos</h2>
        <p className="mt-0.5 text-[15px] text-[var(--muted)]">Quem decidiu e quando.</p>
      </div>
      <ol className="cmd-card overflow-hidden">
        {events.map((event) => (
          <li key={event.id} className="border-t border-[var(--border)] px-3 py-2.5 first:border-t-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="wrap-any text-[14px] font-medium">{cleanHistoryDetail(event.detail)}</p>
              <p className="text-[13px] text-[var(--faint)]">{relativeAndAbsolute(event.createdAt)}</p>
            </div>
            <p className="text-[13px] text-[var(--muted)]">{event.actorName}</p>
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
  drafts,
  onDraft,
  onAction,
  busyId,
}: {
  state: PanelState;
  target: DrawerTarget;
  tab: DrawerTab;
  onTab: (tab: DrawerTab) => void;
  onClose: () => void;
  companyName: (id: string | null) => string;
  onCsv: (quoteId: string, kind: "pc" | "cadastro") => Promise<void>;
  drafts: Record<string, string>;
  onDraft: (id: string, value: string) => void;
  onAction: (payload: Record<string, unknown>, busyKey: string, success?: string) => Promise<boolean>;
  busyId: string | null;
}) {
  const approval = target.kind === "approval" ? state.approvals.find((item) => item.id === target.id) : undefined;
  const order = target.kind === "order" ? state.orders.find((item) => item.id === target.id) : undefined;
  const quoteId = target.kind === "quote" ? target.id : approval?.quoteId ?? order?.quoteId ?? null;
  const quote = quoteId ? state.quotes.find((item) => item.id === quoteId) : undefined;
  const history = state.history.filter((event) => event.entityId === target.id || (quoteId != null && event.entityId === quoteId));
  const [preview, setPreview] = useState("");

  useEffect(() => {
    if (!quoteId || tab !== "arquivos") return;
    fetch(`/api/csv/preview?quoteId=${encodeURIComponent(quoteId)}&kind=pc`)
      .then((response) => response.json())
      .then((data: { preview?: string }) => setPreview(data.preview ?? ""))
      .catch(() => setPreview(""));
  }, [quoteId, tab]);

  const title = approval ? approvalCardTitle(approval) : order?.pcNumber ?? quote?.supplier ?? "Detalhe";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label="Fechar detalhe" className="absolute inset-0 bg-black/20" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-xl flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="mt-0.5 text-[12px] text-[var(--muted)]">
              {companyName(quote?.companyId ?? order?.companyId ?? approval?.companyId ?? null)}
              {quote?.project ? ` · ${quote.project}` : ""}
            </p>
          </div>
          <Button onClick={onClose}>Fechar</Button>
        </div>
        <div className="flex gap-1 border-b border-[var(--border)] px-3 py-2">
          {(
            [
              ["resumo", "Resumo"],
              ["comparativo", "Comparativo"],
              ["arquivos", "CSV"],
              ["historico", "Histórico"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" onClick={() => onTab(id)} className={`h-8 rounded-md px-2.5 text-[13px] ${tab === id ? "bg-[var(--surface-2)] font-medium" : "text-[var(--muted)]"}`}>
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
                  {humanSummary(approvalCardBody(approval, approvalCardTitle(approval))) ? <ExpandText text={humanSummary(approvalCardBody(approval, approvalCardTitle(approval))) ?? ""} /> : null}
                  {approval.amountCents > 0 ? <p>{formatBRL(approval.amountCents)}</p> : null}
                  {formatDay(approval.deadline) ? <p className="text-[var(--muted)]">Prazo {formatDay(approval.deadline)}</p> : null}
                  {state.viewer.canWrite && approval.status === "pendente" ? (
                    <>
                      <textarea
                        value={drafts[approval.id] ?? approval.draftText}
                        onChange={(event) => onDraft(approval.id, event.target.value)}
                        rows={5}
                        className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          variant="primary"
                          disabled={busyId === approval.id}
                          onClick={() =>
                            onAction(
                              { type: approval.kind === "aprovacao" || (approval.kind == null && approval.amountCents > 0) ? "approve" : "approval_resolved", entityType: "approval", entityId: approval.id, draftText: drafts[approval.id] ?? approval.draftText },
                              approval.id,
                            )
                          }
                        >
                          {approval.actionLabel || (approval.kind === "aprovacao" || approval.amountCents > 0 ? "Aprovar" : "Marcar resolvido")}
                        </Button>
                        {approval.kind === "aprovacao" || (approval.kind == null && approval.amountCents > 0) ? (
                          <Button
                            variant="danger"
                            disabled={busyId === approval.id}
                            onClick={() => onAction({ type: "refuse", entityType: "approval", entityId: approval.id, draftText: drafts[approval.id] ?? approval.draftText }, approval.id)}
                          >
                            Recusar
                          </Button>
                        ) : (
                          <Button
                            disabled={busyId === approval.id}
                            onClick={() => onAction({ type: "approval_dismissed", entityType: "approval", entityId: approval.id, draftText: drafts[approval.id] ?? approval.draftText }, approval.id)}
                          >
                            Desconsiderar
                          </Button>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}
              {order ? (
                <div className="space-y-2 text-sm">
                  <p>{order.itemSummary}</p>
                  {order.totalCents > 0 ? <p>{formatBRL(order.totalCents)}</p> : null}
                  {formatBlockReason(order.blockReason, order.updatedAt) ? <p className="text-[var(--rose)]">{formatBlockReason(order.blockReason, order.updatedAt)}</p> : null}
                </div>
              ) : null}
              {quote ? (
                <>
                  {displayText(quote.budgetSummary) ? <p className="text-sm leading-6">{quote.budgetSummary}</p> : null}
                  <div className="overflow-x-auto rounded-md border border-[var(--border)]">
                    <table className="w-full text-left text-[13px]">
                      <thead className="bg-[var(--surface-2)] text-[11px] text-[var(--muted)]">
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
                            <td className="px-2 py-1.5">{item.totalCents ? formatBRL(item.totalCents) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          {tab === "comparativo" ? (
            quote && quote.comparisons.length > 0 ? (
              <div className="overflow-x-auto rounded-md border border-[var(--border)]">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[var(--surface-2)] text-[11px] text-[var(--muted)]">
                    <tr>
                      {["Fornecedor", "Total", "Frete", "Prazo", "Validade"].map((column) => (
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
                        <td className="px-2 py-1.5">{displayText(row.validity) ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">Não há comparativo para este item.</p>
            )
          ) : null}
          {tab === "arquivos" ? (
            <div className="space-y-3">
              {quote ? (
                <>
                  {state.viewer.canWrite ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="primary" onClick={() => onCsv(quote.id, "pc")}>
                        Baixar CSV do PC
                      </Button>
                      <Button onClick={() => onCsv(quote.id, "cadastro")}>CSV de cadastro</Button>
                    </div>
                  ) : null}
                  <pre className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-[11px] leading-5">{preview || "Montando preview…"}</pre>
                </>
              ) : (
                <p className="text-sm text-[var(--muted)]">Sem arquivos para este item.</p>
              )}
            </div>
          ) : null}
          {tab === "historico" ? (
            <ol className="space-y-2">
              {history.length === 0 ? <p className="text-sm text-[var(--muted)]">Ainda não há histórico neste item.</p> : null}
              {history.map((event) => (
                <li key={event.id} className="rounded-md border border-[var(--border)] p-3">
                  <p className="text-sm">{cleanHistoryDetail(event.detail)}</p>
                  <p className="mt-1 text-[12px] text-[var(--muted)]">
                    {event.actorName} · {formatDateTime(event.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
