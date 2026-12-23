import { listAlltrackItems, alltrackConfigured } from "@/lib/alltrack-api";
import { requireOwner } from "@/lib/auth";
import { json } from "@/lib/http";
import { replaceAlltrackItems } from "@/lib/panel";
import { takeActionSlot } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const viewer = await requireOwner(request);
  if (viewer instanceof Response) return viewer;
  if (!takeActionSlot(`alltrack:${viewer.sub}`)) {
    return json({ error: "Muitas atualizações em pouco tempo. Aguarde um instante." }, 429);
  }
  if (!alltrackConfigured()) {
    return json({ error: "ALLTRACK_API_TOKEN ainda não está configurado. O painel segue com os dados atuais." }, 409);
  }
  try {
    const items = await listAlltrackItems();
    const state = await replaceAlltrackItems(viewer.scope, { name: viewer.name, sub: viewer.sub }, items);
    return json({ ...state, imported: items.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível ler o Alltrack.";
    return json({ error: message }, 502);
  }
}
