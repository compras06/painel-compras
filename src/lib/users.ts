import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { adminEmail, adminPasswordConfigured } from "./session";

export type UserRole = "admin" | "viewer";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
};

type UserRow = Record<string, unknown>;

const boot = globalThis as unknown as { painelAdminReady?: Promise<void> };

export async function ensureAuthSchema(): Promise<void> {
  await sql(`create table if not exists users (
    id text primary key,
    name text not null,
    email text not null unique,
    password_hash text not null,
    role text not null,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    last_login_at timestamptz
  )`);
}

export async function ensureAdminUser(): Promise<void> {
  boot.painelAdminReady ??= bootstrapAdmin().catch((error: unknown) => {
    boot.painelAdminReady = undefined;
    throw error;
  });
  await boot.painelAdminReady;
}

async function bootstrapAdmin(): Promise<void> {
  await ensureAuthSchema();
  if (!adminPasswordConfigured()) return;
  const email = adminEmail();
  const password = process.env.PAINEL_ADMIN_PASSWORD!.trim();
  const existing = await findUserByEmail(email);
  const now = new Date().toISOString();
  if (!existing) {
    await sql(
      `insert into users (id, name, email, password_hash, role, active, created_at, updated_at)
       values ($1,$2,$3,$4,'admin', true, $5, $5)`,
      [`usr-${randomUUID()}`, "Admin Compras", email, hashPassword(password), now],
    );
    return;
  }
  await sql(
    `update users set password_hash = $1, role = 'admin', active = true, updated_at = $2 where id = $3`,
    [hashPassword(password), now, existing.id],
  );
}

export async function findUserByEmail(email: string): Promise<(AppUser & { passwordHash: string }) | null> {
  await ensureAuthSchema();
  const rows = await sql<UserRow>("select * from users where email = $1", [email.trim().toLowerCase()]);
  return rows[0] ? mapUser(rows[0], true) : null;
}

export async function findUserById(id: string): Promise<AppUser | null> {
  await ensureAuthSchema();
  const rows = await sql<UserRow>("select * from users where id = $1", [id]);
  return rows[0] ? mapUser(rows[0], false) : null;
}

export async function listUsers(): Promise<AppUser[]> {
  await ensureAuthSchema();
  const rows = await sql<UserRow>("select * from users order by created_at");
  return rows.map((row) => mapUser(row, false));
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<AppUser> {
  await ensureAuthSchema();
  const email = input.email.trim().toLowerCase();
  if (await findUserByEmail(email)) throw new Error("Já existe um usuário com este e-mail.");
  const now = new Date().toISOString();
  const id = `usr-${randomUUID()}`;
  await sql(
    `insert into users (id, name, email, password_hash, role, active, created_at, updated_at)
     values ($1,$2,$3,$4,$5,true,$6,$6)`,
    [id, input.name.trim(), email, hashPassword(input.password), input.role, now],
  );
  const created = await findUserById(id);
  if (!created) throw new Error("Não foi possível criar o usuário.");
  return created;
}

export async function updateUser(
  id: string,
  patch: { active?: boolean; password?: string; role?: UserRole; name?: string },
): Promise<AppUser> {
  const current = await findUserById(id);
  if (!current) throw new Error("Usuário não encontrado.");
  if (current.email === adminEmail() && patch.active === false) {
    throw new Error("O admin principal não pode ser desativado.");
  }
  const now = new Date().toISOString();
  if (patch.password) {
    await sql("update users set password_hash = $1, updated_at = $2 where id = $3", [hashPassword(patch.password), now, id]);
  }
  if (typeof patch.active === "boolean") {
    await sql("update users set active = $1, updated_at = $2 where id = $3", [patch.active, now, id]);
  }
  if (patch.role) {
    if (current.email === adminEmail() && patch.role !== "admin") {
      throw new Error("O admin principal precisa continuar como Admin.");
    }
    await sql("update users set role = $1, updated_at = $2 where id = $3", [patch.role, now, id]);
  }
  if (patch.name?.trim()) {
    await sql("update users set name = $1, updated_at = $2 where id = $3", [patch.name.trim(), now, id]);
  }
  const updated = await findUserById(id);
  if (!updated) throw new Error("Usuário não encontrado.");
  return updated;
}

export async function deleteUser(id: string): Promise<void> {
  const current = await findUserById(id);
  if (!current) throw new Error("Usuário não encontrado.");
  if (current.email === adminEmail()) throw new Error("O admin principal não pode ser excluído.");
  await sql("delete from users where id = $1", [id]);
}

export async function authenticate(email: string, password: string): Promise<AppUser | null> {
  await ensureAdminUser();
  const user = await findUserByEmail(email);
  if (!user || !user.active) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  const now = new Date().toISOString();
  await sql("update users set last_login_at = $1, updated_at = $1 where id = $2", [now, user.id]);
  return { ...user, lastLoginAt: now };
}

function mapUser(row: UserRow, withHash: true): AppUser & { passwordHash: string };
function mapUser(row: UserRow, withHash: false): AppUser;
function mapUser(row: UserRow, withHash: boolean): AppUser | (AppUser & { passwordHash: string }) {
  const user: AppUser = {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: row.role === "admin" ? "admin" : "viewer",
    active: row.active === true || row.active === "t" || row.active === "true",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  };
  return withHash ? { ...user, passwordHash: String(row.password_hash) } : user;
}
