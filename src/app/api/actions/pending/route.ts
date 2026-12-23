import { requirePendingAccess } from "@/lib/auth";
import { json } from "@/lib/http";
import { listPending } from "@/lib/panel";

export async function GET(request: Request) {
  const viewer = await requirePendingAccess(request);
  if (viewer instanceof Response) return viewer;
  try {
    const actions = await listPending(viewer.scope);
    return json({ actions });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao listar a fila.";
    return json({ error: message }, 500);
  }
}
