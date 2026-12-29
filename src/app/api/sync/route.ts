import { requireSyncAccess } from "@/lib/auth";
import { asRecord, badRequest, json, readJson } from "@/lib/http";
import { saveLegacySnapshot } from "@/lib/legacy";
import { applySync } from "@/lib/panel";

export async function POST(request: Request) {
  const viewer = await requireSyncAccess(request);
  if (viewer instanceof Response) return viewer;

  let body: unknown;
  try {
    body = await readJson(request, 8_000_000);
  } catch (error) {
    const message = error instanceof Error && error.message === "payload_too_large" ? "Snapshot grande demais." : "JSON inválido.";
    return badRequest(message);
  }

  const snapshot = asRecord(body);
  if (!snapshot) return badRequest("Snapshot inválido.");

  try {
    if (snapshot.legacy != null) await saveLegacySnapshot(viewer.scope, snapshot.legacy);
    const onlyLegacy = snapshot.legacy != null && !Array.isArray(snapshot.quotes);
    if (onlyLegacy) return json({ ok: true, legacy: true });
    const state = await applySync(viewer.scope, { name: viewer.name, sub: viewer.sub }, snapshot);
    return json(state);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível aplicar o snapshot.";
    return json({ error: message }, 400);
  }
}
