import { authenticate, ensureAdminUser } from "@/lib/users";
import { adminPasswordConfigured, sessionCookie, signSession } from "@/lib/session";
import { asRecord, asString, badRequest, json, readJson } from "@/lib/http";
import { takeActionSlot } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!takeActionSlot(`login:${ip}`)) {
    return json({ error: "Muitas tentativas. Aguarde um instante." }, 429);
  }
  if (!adminPasswordConfigured()) {
    return json({ error: "O dono precisa configurar PAINEL_ADMIN_PASSWORD e SESSION_SECRET nos Secrets do app." }, 503);
  }

  let body: unknown;
  try {
    body = await readJson(request, 4_000);
  } catch {
    return badRequest("JSON inválido.");
  }
  const record = asRecord(body);
  const email = asString(record?.email, 160);
  const password = typeof record?.password === "string" ? record.password : "";
  if (!email || !password) return json({ error: "E-mail ou senha inválidos" }, 401);

  await ensureAdminUser();
  const user = await authenticate(email, password);
  if (!user) return json({ error: "E-mail ou senha inválidos" }, 401);
  const token = signSession(user.id);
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
