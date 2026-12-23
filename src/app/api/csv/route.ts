import { requireViewer } from "@/lib/auth";
import { badRequest, json } from "@/lib/http";
import { buildCsv } from "@/lib/panel";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const quoteId = url.searchParams.get("quoteId")?.trim() ?? "";
  const kind = url.searchParams.get("kind") === "cadastro" ? "cadastro" : "pc";
  if (!quoteId || quoteId.length > 80) return badRequest("Informe a cotação.");

  try {
    const csv = await buildCsv(viewer.scope, quoteId, kind);
    return new Response(csv.body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${csv.filename}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível gerar o CSV.";
    return json({ error: message }, 400);
  }
}
