import { requireViewer } from "@/lib/auth";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return Response.json(
    { ok: true, aviso: "Abrir pasta local não está disponível neste painel publicado." },
    { headers: { "cache-control": "private, no-store" } },
  );
}
