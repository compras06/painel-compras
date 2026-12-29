import { requireOwner } from "@/lib/auth";
import { asRecord, asString, badRequest, json, readJson } from "@/lib/http";
import { applyAction, loadState, type ActionInput } from "@/lib/panel";
import { takeActionSlot } from "@/lib/rate-limit";

const TYPES = new Set(["approve", "refuse", "save_edit", "generate_csv", "resolve_doubt", "quote_resolved", "quote_dismissed", "quote_ordered", "approval_resolved", "approval_dismissed"]);
const ENTITIES = new Set(["approval", "quote", "order", "doubt"]);

export async function POST(request: Request) {
  const viewer = await requireOwner(request);
  if (viewer instanceof Response) return viewer;
  if (!takeActionSlot(viewer.sub)) {
    return json({ error: "Muitas ações em pouco tempo. Aguarde um instante e tente de novo." }, 429);
  }

  let body: unknown;
  try {
    body = await readJson(request, 16_000);
  } catch (error) {
    const message = error instanceof Error && error.message === "payload_too_large" ? "Pedido grande demais." : "JSON inválido.";
    return badRequest(message);
  }

  const record = asRecord(body);
  if (!record) return badRequest("Corpo inválido.");
  const type = asString(record.type, 40);
  const entityType = asString(record.entityType, 40);
  const entityId = asString(record.entityId, 80);
  if (!type || !TYPES.has(type) || !entityType || !ENTITIES.has(entityType) || !entityId) {
    return badRequest("Informe type, entityType e entityId válidos.");
  }

  const draftText = typeof record.draftText === "string" ? record.draftText : undefined;
  const answer = typeof record.answer === "string" ? record.answer : undefined;
  if (draftText && draftText.length > 4000) return badRequest("O rascunho ultrapassa 4.000 caracteres.");
  if (answer && answer.length > 4000) return badRequest("A resposta ultrapassa 4.000 caracteres.");
  const csvKind = record.csvKind === "cadastro" ? "cadastro" : "pc";
  const ocNumber = typeof record.ocNumber === "string" ? record.ocNumber : undefined;
  if (ocNumber && ocNumber.length > 40) return badRequest("O número da OC ultrapassa 40 caracteres.");

  const input: ActionInput = {
    type: type as ActionInput["type"],
    entityType: entityType as ActionInput["entityType"],
    entityId,
    draftText,
    csvKind,
    answer,
    ocNumber,
  };

  try {
    await applyAction(viewer.scope, { name: viewer.name, sub: viewer.sub }, input);
    const state = await loadState(viewer.scope, {
      name: viewer.name,
      email: viewer.email,
      role: viewer.role,
      simulated: viewer.simulated,
      canWrite: viewer.canWrite,
    });
    return json(state);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível registrar a ação.";
    return json({ error: message }, 400);
  }
}
