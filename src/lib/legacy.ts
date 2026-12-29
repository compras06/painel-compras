import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { internalId } from "./ids";
import type { Scope } from "./types";

const TIPOS = new Set([
  "baixa",
  "adiar",
  "comentar",
  "cobrar",
  "cobrar_de_novo",
  "aprovar",
  "ajustar",
  "cancelar",
  "alltrack",
  "gerar_csv_pc",
  "lancei_pc",
  "resolvido_cotacao",
  "desconsiderar_cotacao",
  "reconectar_whatsapp",
  "reconectar_outlook",
  "reconectar_alltrack",
  "gerar_csv_cadastro",
  "cobrar_aprovacao",
  "residuo_baixado",
  "nao_residuo",
  "instrucao_victor",
  "pergunta",
  "pausa_geral",
  "retomar",
  "engano",
  "definir_empresa",
  "marcar_urgente",
  "tirar_urgente",
]);

export async function ensureLegacyTables(): Promise<void> {
  await sql(`create table if not exists legacy_snapshots (
    scope text primary key,
    payload text not null,
    updated_at timestamptz not null default now()
  )`);
  await sql(`create table if not exists legacy_actions (
    id text primary key,
    scope text not null,
    payload text not null,
    created_at timestamptz not null default now()
  )`);
}

export async function saveLegacySnapshot(scope: Scope, payload: unknown): Promise<void> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("O JSON legacy precisa ser o objeto de painel_dados.");
  }
  await ensureLegacyTables();
  await sql(
    `insert into legacy_snapshots (scope, payload, updated_at) values ($1,$2,now())
     on conflict (scope) do update set payload = excluded.payload, updated_at = now()`,
    [scope, JSON.stringify(payload)],
  );
}

export async function loadLegacySnapshot(scope: Scope): Promise<unknown | null> {
  await ensureLegacyTables();
  const rows = await sql<{ payload: string }>("select payload from legacy_snapshots where scope = $1", [scope]);
  if (!rows[0]) return null;
  return JSON.parse(rows[0].payload) as unknown;
}

export async function listLegacyActions(scope: Scope): Promise<Record<string, unknown>[]> {
  await ensureLegacyTables();
  const rows = await sql<{ payload: string }>(
    "select payload from legacy_actions where scope = $1 order by created_at",
    [scope],
  );
  return rows.map((row) => JSON.parse(row.payload) as Record<string, unknown>);
}

function limpar(value: unknown): string {
  if (value == null) return "";
  return String(value).replace(/[\r\n]+/g, " ").replace(/;/g, ",").trim();
}

function tipoAceito(tipo: unknown): tipo is string {
  return typeof tipo === "string" && (TIPOS.has(tipo) || /^[a-z][a-z0-9_]{0,40}$/.test(tipo));
}

export async function recordLegacyAction(
  scope: Scope,
  actor: { name: string },
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!tipoAceito(body.tipo) || body.alvo == null || String(body.alvo).trim() === "") {
    throw new Error("ação não aceita por este servidor");
  }
  await ensureLegacyTables();
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, "").slice(0, 14);
  const action: Record<string, unknown> = {
    ...body,
    id: `P-${stamp}-${randomUUID().replace(/-/g, "").slice(0, 6)}`,
    criado_em: now.toISOString(),
    origem: "painel_victor",
    usuario: actor.name,
    texto_victor: limpar(body.texto_victor),
  };
  if ("evidencia" in action) action.evidencia = limpar(action.evidencia);
  const id = String(action.id);
  await sql("insert into legacy_actions (id, scope, payload, created_at) values ($1,$2,$3,$4)", [
    internalId(scope, id),
    scope,
    JSON.stringify(action),
    now.toISOString(),
  ]);
  await sql(
    `insert into pending_actions (id, scope, action_type, entity_type, entity_id, payload, status, created_at)
     values ($1,$2,$3,'legacy',$4,$5,'pending',$6)`,
    [
      internalId(scope, id),
      scope,
      String(action.tipo),
      internalId(scope, String(action.alvo).slice(0, 80)),
      JSON.stringify({ legacy: action }),
      now.toISOString(),
    ],
  );
  return action;
}
