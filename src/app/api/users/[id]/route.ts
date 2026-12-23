import { requireOwner } from "@/lib/auth";
import { asRecord, badRequest, json, readJson } from "@/lib/http";
import { deleteUser, updateUser } from "@/lib/users";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireOwner(request);
  if (viewer instanceof Response) return viewer;
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await readJson(request, 4_000);
  } catch {
    return badRequest("JSON inválido.");
  }
  const record = asRecord(body);
  if (!record) return badRequest("Corpo inválido.");
  try {
    const user = await updateUser(id, {
      active: typeof record.active === "boolean" ? record.active : undefined,
      password: typeof record.password === "string" ? record.password : undefined,
      role: record.role === "admin" || record.role === "viewer" ? record.role : undefined,
      name: typeof record.name === "string" ? record.name : undefined,
    });
    return json({ user });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Não foi possível atualizar o usuário." }, 400);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireOwner(request);
  if (viewer instanceof Response) return viewer;
  const { id } = await context.params;
  try {
    await deleteUser(id);
    return json({ ok: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Não foi possível excluir o usuário." }, 400);
  }
}
