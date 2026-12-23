import { requireIdentity, requireTeamRole } from "../../cursor/identity";
import type { Scope } from "./types";

export type Viewer = {
  name: string;
  sub: string;
  simulated: boolean;
  scope: Scope;
};

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (identity.appVisibility === "team") {
    const allowed = requireTeamRole(identity, ["admin", "member", "service"]);
    if (allowed instanceof Response) return allowed;
  }

  const name =
    identity.kind === "key"
      ? identity.name || "Chave de integração"
      : identity.name || identity.email || "Comprador";
  return {
    name,
    sub: identity.sub,
    simulated: identity.simulated,
    scope: identity.stage === "preview" ? "preview" : "production",
  };
}
