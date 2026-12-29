"use client";

import { FormEvent, useEffect, useState } from "react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 503) {
          const data = (await response.json()) as { error?: string };
          setLocked(true);
          setError(data.error || "O dono precisa configurar SESSION_SECRET nos Secrets do app.");
          return;
        }
        if (response.ok) window.location.href = "/";
      })
      .catch(() => undefined);
  }, []);

  async function enterWithGrokBot() {
    if (locked) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/cursor-sso", { method: "POST" });
      if (response.status === 401) {
        setError("Use e-mail e senha para entrar.");
        return;
      }
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível entrar com a conta Grok Bot.");
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Use e-mail e senha para entrar.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json()) as { error?: string };
      if (response.status === 503) {
        setLocked(true);
        setError(data.error || "O dono precisa configurar SESSION_SECRET nos Secrets do app.");
        return;
      }
      if (!response.ok) throw new Error(data.error || "E-mail ou senha inválidos");
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "E-mail ou senha inválidos");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow)]">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--faint)]">Grupo Alltech</p>
        <h1 className="mt-1 text-lg font-semibold">Painel Compras</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">Entre com seu e-mail e senha.</p>
        {locked ? (
          <p className="mt-4 rounded-md bg-[var(--amber-bg)] px-3 py-2 text-sm text-[var(--amber)]">
            O dono precisa configurar SESSION_SECRET nos Secrets do app. O login permanece bloqueado até isso.
          </p>
        ) : null}
        <label className="mt-4 block text-[12px] text-[var(--muted)]" htmlFor="email">
          E-mail
        </label>
        <input
          id="email"
          type="email"
          value={email}
          disabled={locked || busy}
          onChange={(event) => setEmail(event.target.value)}
          className="mt-1 min-h-10 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[15px]"
          autoComplete="username"
        />
        <label className="mt-3 block text-[12px] text-[var(--muted)]" htmlFor="password">
          Senha
        </label>
        <input
          id="password"
          type="password"
          value={password}
          disabled={locked || busy}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-1 min-h-10 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[15px]"
          autoComplete="current-password"
        />
        {error && !locked ? <p className="mt-3 text-sm text-[var(--rose)]">{error}</p> : null}
        <button type="submit" disabled={locked || busy} className="mt-4 min-h-10 w-full rounded-md bg-[var(--accent)] text-[15px] font-medium text-[#04130d] disabled:opacity-60">
          Entrar
        </button>
        <button
          type="button"
          disabled={locked || busy}
          onClick={() => void enterWithGrokBot()}
          className="mt-2 min-h-10 w-full rounded-md border border-[var(--border)] text-[15px] disabled:opacity-60"
        >
          Entrar com conta Grok Bot
        </button>
      </form>
    </main>
  );
}
