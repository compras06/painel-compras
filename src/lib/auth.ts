import { timingSafeEqual } from "node:crypto";
import { requireIdentity, requireTeamRole, type VerifiedIdentity } from "../../cursor/identity";
import type { Scope } from "./types";

export type Viewer = {
  name: string;
  sub: string;
  simulated: boolean;
  scope: Scope;
  canWrite: boolean;
};

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (identity.appVisibility === "team") {
    const allowed = requireTeamRole(identity, ["admin", "member", "service"]);
    if (allowed instanceof Response) return allowed;
  }

  return viewerFromIdentity(identity);
}

export async function requireOwner(request: Request): Promise<Viewer | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!viewer.canWrite) {
    return Response.json(
      { error: "Só o dono do app pode gravar decisões e atualizar os dados." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  return viewer;
}

export async function requireSyncAccess(request: Request): Promise<Viewer | Response> {
  if (syncTokenMatches(request)) {
    return {
      name: "Bia",
      sub: "bia-sync",
      simulated: false,
      scope: "production",
      canWrite: true,
    };
  }
  return requireOwner(request);
}

export async function requirePendingAccess(request: Request): Promise<Viewer | Response> {
  if (syncTokenMatches(request)) {
    return {
      name: "Bia",
      sub: "bia-sync",
      simulated: false,
      scope: "production",
      canWrite: false,
    };
  }
  return requireViewer(request);
}

function viewerFromIdentity(identity: VerifiedIdentity): Viewer {
  const name =
    identity.kind === "key"
      ? identity.name || "Chave de integração"
      : identity.name || identity.email || "Comprador";
  return {
    name,
    sub: identity.sub,
    simulated: identity.simulated,
    scope: identity.stage === "preview" ? "preview" : "production",
    canWrite: isOwner(identity),
  };
}

function isOwner(identity: VerifiedIdentity): boolean {
  if (identity.kind !== "person") return false;
  if (identity.appVisibility === "private") return true;
  if (identity.appVisibility === "team") return identity.teamRole === "admin";
  return false;
}

function syncTokenMatches(request: Request): boolean {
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
