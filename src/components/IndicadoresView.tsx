"use client";

import { useMemo, useState } from "react";
import { projectBalances } from "@/lib/budget";
import { formatBRL } from "@/lib/format";
import { buildKpis, type DrillItem, type KpiCard } from "@/lib/kpis";
import type { PanelState } from "@/lib/types";

export function IndicadoresView({
  state,
  onOpen,
  onFilterProject,
}: {
  state: PanelState;
  onOpen: (target: { kind: "quote" | "approval" | "order"; id: string }) => void;
  onFilterProject: (project: string, costCenter: string) => void;
}) {
  const kpis = useMemo(() => buildKpis(state), [state]);
  const balances = useMemo(() => projectBalances(state).filter((row) => row.alert || row.over), [state]);
  const [openId, setOpenId] = useState<KpiCard["id"] | null>(kpis[0]?.id ?? null);
  const selected = kpis.find((kpi) => kpi.id === openId) ?? null;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Indicadores</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Clique em um card para ver os itens por trás do número.</p>
      </div>

      <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => (
          <button
            key={kpi.id}
            type="button"
            onClick={() => setOpenId(kpi.id)}
            className={`rounded-xl border px-3 py-3 text-left ${
              openId === kpi.id ? "border-zinc-500 bg-[var(--surface-2)]" : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <span className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
              {kpi.tone ? (
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${kpi.tone === "rose" ? "bg-[var(--rose)]" : "bg-[var(--amber)]"}`} />
              ) : null}
              {kpi.label}
            </span>
            <span className="mt-2 block text-xl font-semibold">{kpi.value}</span>
            <span className="mt-1 block text-xs text-[var(--faint)]">{kpi.hint}</span>
          </button>
        ))}
      </section>

      {selected ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{selected.label}</h3>
          {selected.rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-sm text-[var(--muted)]">
              Ainda não há itens para este indicador.
            </p>
          ) : (
            selected.rows.map((row) => <DrillRow key={row.id} row={row} onOpen={onOpen} />)
          )}
        </section>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Saldo por Projeto/CC</h3>
        <p className="text-xs text-[var(--muted)]">Só entram projetos acima de 85% do target ou já estourados. A barra soma o já gasto e o que está em cotação ou aprovação.</p>
        {balances.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-sm text-[var(--muted)]">
            Nenhum projeto acima de 85% do target.
          </p>
        ) : (
          balances.map((row) => {
            const target = row.targetCents ?? 0;
            const spentPct = target > 0 ? Math.min(100, (row.spentCents / target) * 100) : 0;
            const pipePct = target > 0 ? Math.min(100 - spentPct, (row.pipelineCents / target) * 100) : 0;
            return (
              <button
                key={`${row.project}-${row.costCenter}`}
                type="button"
                onClick={() => onFilterProject(row.project, row.costCenter)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-left"
              >
                <span className="flex items-start justify-between gap-2">
                  <span>
                    <span className="block text-sm">{row.project}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">{row.costCenter || "sem CC"}</span>
                  </span>
                  <span className={`text-xs ${row.over ? "text-[var(--rose)]" : "text-[var(--amber)]"}`}>
                    {row.usedPct == null ? "—" : `${row.usedPct.toFixed(0)}%`}
                  </span>
                </span>
                <span className="mt-2 block h-2 overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <span className="flex h-full">
                    <span className="bg-[var(--muted)]" style={{ width: `${spentPct}%` }} />
                    <span className={row.over ? "bg-[var(--rose)]" : "bg-[var(--amber)]"} style={{ width: `${pipePct}%` }} />
                  </span>
                </span>
                <span className="mt-2 block text-xs text-[var(--muted)]">
                  {[row.targetCents ? `Target ${formatBRL(row.targetCents)}` : null, row.spentCents ? `já gasto ${formatBRL(row.spentCents)}` : null, row.pipelineCents ? `em cotação/aprovação ${formatBRL(row.pipelineCents)}` : null].filter(Boolean).join(" · ")}
                </span>
              </button>
            );
          })
        )}
      </section>
    </div>
  );
}

function DrillRow({
  row,
  onOpen,
}: {
  row: DrillItem;
  onOpen: (target: { kind: "quote" | "approval" | "order"; id: string }) => void;
}) {
  const target = row.approvalId
    ? ({ kind: "approval", id: row.approvalId } as const)
    : row.orderId
      ? ({ kind: "order", id: row.orderId } as const)
      : row.quoteId
        ? ({ kind: "quote", id: row.quoteId } as const)
        : null;
  const content = (
    <>
      <span className="block text-sm">{row.title}</span>
      <span className="mt-1 block text-xs text-[var(--muted)]">{row.detail}</span>
    </>
  );
  if (!target) {
    return <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">{content}</div>;
  }
  return (
    <button type="button" className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left" onClick={() => onOpen(target)}>
      {content}
    </button>
  );
}
