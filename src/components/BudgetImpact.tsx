"use client";

import { budgetImpact } from "@/lib/budget";
import { formatBRL } from "@/lib/format";
import type { PanelState } from "@/lib/types";

export function BudgetImpactCard({
  state,
  project,
  costCenter,
  thisPurchaseCents,
  quoteId,
  approvalId,
}: {
  state: PanelState;
  project: string | null;
  costCenter: string | null;
  thisPurchaseCents: number;
  quoteId?: string | null;
  approvalId?: string | null;
}) {
  const impact = budgetImpact(state, { project, costCenter, thisPurchaseCents, quoteId, approvalId });
  const target = impact.targetCents ?? 0;
  const spentPct = target > 0 ? Math.min(100, (impact.spentCents / target) * 100) : 0;
  const thisPct = target > 0 ? Math.min(100 - spentPct, (impact.thisPurchaseCents / target) * 100) : 0;

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <p className="text-sm font-medium">Impacto no orçamento do projeto/CC</p>
      <p className="mt-1 text-xs text-[var(--muted)]">
        {impact.project}
        {impact.costCenter ? ` · ${impact.costCenter}` : ""} · só informa, não bloqueia aprovação nem CSV.
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]">
        <div className="flex h-full">
          <span className="bg-[var(--muted)]" style={{ width: `${spentPct}%` }} />
          <span className={impact.over ? "bg-[var(--rose)]" : "bg-[var(--amber)]"} style={{ width: `${thisPct}%` }} />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <dt className="text-[var(--muted)]">Target</dt>
          <dd>{impact.targetCents == null ? "não informado" : formatBRL(impact.targetCents)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Já gasto</dt>
          <dd>{formatBRL(impact.spentCents)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">+ Esta compra</dt>
          <dd>{formatBRL(thisPurchaseCents)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">= Saldo restante</dt>
          <dd className={impact.remainingCents == null ? "" : impact.over ? "text-[var(--rose)]" : "text-[var(--ok)]"}>
            {impact.remainingCents == null ? "sem target" : formatBRL(impact.remainingCents)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
