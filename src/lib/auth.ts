import { timingSafeEqual } from "node:crypto";
import { cookieFromRequest, readSession } from "./session";
import type { Scope } from "./types";
import { ensureAdminUser, findUserById, type UserRole } from "./users";

export type Viewer = {
  name: string;
  email: string;
  sub: string;
  role: UserRole;
  simulated: boolean;
  scope: Scope;
  canWrite: boolean;
};

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  await ensureAdminUser();
  const session = readSession(cookieFromRequest(request));
  if (!session) return unauthorized();
  const user = await findUserById(session.uid);
  if (!user || !user.active || user.sessionVersion !== session.sv) return unauthorized();
  return {
    name: user.name,
    email: user.email,
    sub: user.id,
    role: user.role,
    simulated: false,
    scope: "production",
    canWrite: user.role === "admin",
  };
}

export async function requireOwner(request: Request): Promise<Viewer | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!viewer.canWrite) {
    return Response.json(
      { error: "Seu perfil é somente visualização." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  return viewer;
}

export async function requireSyncAccess(request: Request): Promise<Viewer | Response> {
  if (syncTokenMatches(request)) {
    return {
      name: "Bia",
      email: "",
      sub: "bia-sync",
      role: "admin",
      simulated: false,
      scope: "production",
      canWrite: true,
    };
  }
  return requireOwner(request);
}

export function syncTokenMatches(request: Request): boolean {
  const expected = process.env.BIA_SYNC_TOKEN?.trim() ?? "";
  if (!expected) return false;
  const header = request.headers.get("x-bia-sync-token")?.trim() ?? "";
  const bearer = request.headers.get("authorization")?.trim() ?? "";
  const provided = header || (bearer.toLowerCase().startsWith("bearer ") ? bearer.slice(7).trim() : "");
  if (!provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function unauthorized(): Response {
  return Response.json({ error: "Não autenticado." }, { status: 401, headers: { "cache-control": "private, no-store" } });
}
