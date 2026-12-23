import { requireOwner, requireViewer } from "@/lib/auth";
import { asRecord, asString, badRequest, json, readJson } from "@/lib/http";
import { createUser, listUsers } from "@/lib/users";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (viewer.role !== "admin") return json({ error: "Seu perfil é somente visualização." }, 403);
  return json({ users: await listUsers() });
}

export async function POST(request: Request) {
  const viewer = await requireOwner(request);
  if (viewer instanceof Response) return viewer;
  let body: unknown;
  try {
    body = await readJson(request, 4_000);
  } catch {
    return badRequest("JSON inválido.");
  }
  const record = asRecord(body);
  const name = asString(record?.name, 80);
  const email = asString(record?.email, 160);
  const password = typeof record?.password === "string" ? record.password : "";
  const role = record?.role === "admin" ? "admin" : record?.role === "viewer" ? "viewer" : null;
  if (!name || !email || password.length < 8 || !role) {
    return badRequest("Informe nome, e-mail, senha com pelo menos 8 caracteres e perfil.");
  }
  try {
    const user = await createUser({ name, email, password, role });
    return json({ user });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Não foi possível criar o usuário." }, 400);
  }
}
