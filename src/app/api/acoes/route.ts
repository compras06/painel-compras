import { requireViewer } from "@/lib/auth";
import { listLegacyActions } from "@/lib/legacy";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const actions = await listLegacyActions(viewer.scope);
  return Response.json(actions, { headers: { "cache-control": "private, no-store" } });
}
