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
    return json({ filename: csv.filename, preview: csv.body.replace(/^\uFEFF/, "") });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível montar o preview.";
    return json({ error: message }, 400);
  }
}
