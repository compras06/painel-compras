import { requireBiaOrViewer, syncTokenMatches } from "@/lib/auth";
import { asRecord, badRequest, json, readJson } from "@/lib/http";
import { ackPending } from "@/lib/panel";

export async function POST(request: Request) {
  if (!syncTokenMatches(request)) {
    const viewer = await requireBiaOrViewer(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.sub !== "bia-sync") return json({ error: "A confirmação da fila exige o token da Bia." }, 403);
  }
  const viewer = await requireBiaOrViewer(request);
  if (viewer instanceof Response) return viewer;

  let body: unknown;
  try {
    body = await readJson(request, 16_000);
  } catch {
    return badRequest("JSON inválido.");
  }
  const record = asRecord(body);
  const ids = Array.isArray(record?.ids) ? record.ids.filter((id): id is string => typeof id === "string" && id.trim() !== "").map((id) => id.trim()) : [];
  const status = record?.status === "consumed" ? "consumed" : record?.status === "applied" ? "applied" : null;
  if (ids.length === 0 || ids.length > 200 || !status) return badRequest("Informe ids e status applied ou consumed.");
  const updated = await ackPending(viewer.scope, ids, status);
  return json({ updated });
}
