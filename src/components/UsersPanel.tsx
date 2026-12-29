"use client";

import { FormEvent, useEffect, useState } from "react";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "viewer";
  active: boolean;
};

export function UsersPanel({ onClose }: { onClose: () => void }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "viewer">("viewer");

  async function load() {
    const response = await fetch("/api/users", { cache: "no-store" });
    const data = (await response.json()) as { users?: UserRow[]; error?: string };
    if (!response.ok) throw new Error(data.error || "Não foi possível listar usuários.");
    setUsers(data.users ?? []);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/users", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as { users?: UserRow[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Não foi possível listar usuários.");
        if (!cancelled) setUsers(data.users ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Falha ao listar.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const response = await fetch("/api/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password, role }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Não foi possível criar.");
      return;
    }
    setName("");
    setEmail("");
    setPassword("");
    setRole("viewer");
    await load();
  }

  async function patch(id: string, body: Record<string, unknown>) {
    setError(null);
    const response = await fetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) setError(data.error || "Não foi possível atualizar.");
    await load();
  }

  async function remove(id: string) {
    setError(null);
    const response = await fetch(`/api/users/${id}`, { method: "DELETE" });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) setError(data.error || "Não foi possível excluir.");
    await load();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label="Fechar usuários" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-lg flex-col border-l border-[var(--border)] bg-[var(--sidebar)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-4">
          <h2 className="text-base font-semibold">Usuários</h2>
          <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-sm" onClick={onClose}>
            Fechar
          </button>
        </div>
        <div className="panel-scroll flex-1 space-y-4 overflow-auto p-4">
          {error ? <p className="text-sm text-[var(--rose)]">{error}</p> : null}
          <form onSubmit={create} className="space-y-2 rounded-xl border border-[var(--border)] p-3">
            <p className="text-sm font-medium">Novo usuário</p>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
            <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="E-mail" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
            <input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Senha inicial" type="password" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
            <select value={role} onChange={(event) => setRole(event.target.value === "admin" ? "admin" : "viewer")} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm">
              <option value="viewer">Visualização</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white">
              Criar
            </button>
          </form>
          <ul className="space-y-2">
            {users.map((user) => (
              <li key={user.id} className="rounded-xl border border-[var(--border)] p-3">
                <p className="text-sm font-medium">{user.name}</p>
                <p className="text-xs text-[var(--muted)]">
                  {user.email} · {user.role === "admin" ? "Admin" : "Visualização"} · {user.active ? "ativo" : "inativo"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs" onClick={() => patch(user.id, { active: !user.active })}>
                    {user.active ? "Desativar" : "Ativar"}
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs"
                    onClick={() => {
                      const next = window.prompt("Nova senha");
                      if (next) void patch(user.id, { password: next });
                    }}
                  >
                    Redefinir senha
                  </button>
                  <button type="button" className="rounded-lg border border-rose-500/40 px-2 py-1 text-xs text-[var(--rose)]" onClick={() => remove(user.id)}>
                    Excluir
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
