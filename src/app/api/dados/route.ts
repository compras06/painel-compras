import { requireViewer } from "@/lib/auth";
import { loadLegacySnapshot } from "@/lib/legacy";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const data = await loadLegacySnapshot(viewer.scope);
  if (!data) {
    return Response.json(
      { erro: "painel_dados.json ainda não chegou" },
      { status: 404, headers: { "cache-control": "private, no-store" } },
    );
  }
  return Response.json(data, { headers: { "cache-control": "private, no-store" } });
}
