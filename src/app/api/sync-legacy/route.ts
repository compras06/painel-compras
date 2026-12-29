import { requireSyncAccess } from "@/lib/auth";
import { asRecord, badRequest, json, readJson } from "@/lib/http";
import { saveLegacySnapshot } from "@/lib/legacy";

export async function POST(request: Request) {
  const viewer = await requireSyncAccess(request);
  if (viewer instanceof Response) return viewer;
  let body: unknown;
  try {
    body = await readJson(request, 8_000_000);
  } catch (error) {
    const message = error instanceof Error && error.message === "payload_too_large" ? "JSON legacy grande demais." : "JSON inválido.";
    return badRequest(message);
  }
  const record = asRecord(body);
  const payload = record && "legacy" in record ? record.legacy : body;
  try {
    await saveLegacySnapshot(viewer.scope, payload);
    return json({ ok: true, gravado: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Não foi possível gravar o JSON legacy." }, 400);
  }
}
