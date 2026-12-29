import { requireOwner } from "@/lib/auth";
import { asRecord, readJson } from "@/lib/http";
import { recordLegacyAction } from "@/lib/legacy";

export async function POST(request: Request) {
  const viewer = await requireOwner(request);
  if (viewer instanceof Response) return viewer;
  let body: unknown;
  try {
    body = await readJson(request, 200_000);
  } catch {
    return Response.json({ erro: "JSON inválido." }, { status: 400, headers: { "cache-control": "private, no-store" } });
  }
  const record = asRecord(body);
  if (!record) return Response.json({ erro: "ação não aceita por este servidor" }, { status: 400 });
  try {
    const action = await recordLegacyAction(viewer.scope, { name: viewer.name }, record);
    return Response.json(action, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "ação não aceita por este servidor";
    return Response.json(
      { erro: message, tipo: String(record.tipo ?? ""), dica: "Recarregue o painel e tente de novo." },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }
}
