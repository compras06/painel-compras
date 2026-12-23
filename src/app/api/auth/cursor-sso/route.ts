import { requireIdentity } from "../../../../../cursor/identity";
import { adminEmail, sessionCookie, sessionReady, signSession } from "@/lib/session";
import { ensureAdminUser, findUserByEmail } from "@/lib/users";
import { json } from "@/lib/http";

export async function POST(request: Request) {
  if (!sessionReady()) {
    return json({ error: "Sessão indisponível." }, 503);
  }

  const identity = await requireIdentity(request);
  if (identity instanceof Response) return json({ error: "Não autenticado." }, 401);
  if (!identity.verified || identity.simulated || identity.kind !== "person") {
    return json({ error: "Não autenticado." }, 401);
  }

  const owner =
    identity.appVisibility === "private" ||
    (identity.appVisibility === "team" && identity.teamRole === "admin");
  if (!owner) return json({ error: "Não autenticado." }, 401);

  await ensureAdminUser();
  const admin = await findUserByEmail(adminEmail());
  if (!admin || !admin.active) return json({ error: "Não autenticado." }, 401);

  const token = signSession(admin.id, admin.sessionVersion);
  if (!token) return json({ error: "Sessão indisponível." }, 503);
  return new Response(JSON.stringify({ user: { name: admin.name, email: admin.email, role: admin.role } }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": sessionCookie(token),
    },
  });
}
