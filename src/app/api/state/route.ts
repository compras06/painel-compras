import { requireViewer } from "@/lib/auth";
import { json } from "@/lib/http";
import { loadState } from "@/lib/panel";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    const state = await loadState(viewer.scope, {
      name: viewer.name,
      email: viewer.email,
      role: viewer.role,
      simulated: viewer.simulated,
      canWrite: viewer.canWrite,
    });
    return json(state);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao carregar o painel.";
    return json({ error: message }, 500);
  }
}
