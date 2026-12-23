import { authenticate, ensureAdminUser } from "@/lib/users";
import { sessionCookie, sessionReady, signSession } from "@/lib/session";
import { asRecord, badRequest, json, readJson } from "@/lib/http";
import { loginFailuresExceeded, recordLoginFailure } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (!sessionReady()) {
    return json({ error: "O dono precisa configurar SESSION_SECRET nos Secrets do app." }, 503);
  }

  let body: unknown;
  try {
    body = await readJson(request, 4_000);
  } catch {
    return badRequest("JSON inválido.");
  }
  const record = asRecord(body);
  const email = typeof record?.email === "string" ? record.email.trim().toLowerCase() : "";
  const password = typeof record?.password === "string" ? record.password.trim() : "";
  if (!email || !password) return json({ error: "E-mail ou senha inválidos" }, 401);

  if (loginFailuresExceeded(email)) {
    return json({ error: "Muitas tentativas. Aguarde um instante." }, 429);
  }

  await ensureAdminUser();
  const user = await authenticate(email, password);
  if (!user) {
    recordLoginFailure(email);
    return json({ error: "E-mail ou senha inválidos" }, 401);
  }
  const token = signSession(user.id, user.sessionVersion);
  if (!token) return json({ error: "Sessão indisponível." }, 503);
  return new Response(JSON.stringify({ user: { name: user.name, email: user.email, role: user.role } }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": sessionCookie(token),
    },
  });
}
