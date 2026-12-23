import { requireViewer } from "@/lib/auth";
import { sessionReady } from "@/lib/session";
import { json } from "@/lib/http";

export async function GET(request: Request) {
  if (!sessionReady()) {
    return json({ error: "O dono precisa configurar SESSION_SECRET nos Secrets do app.", configured: false }, 503);
  }
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return json({ name: viewer.name, email: viewer.email, role: viewer.role, canWrite: viewer.canWrite });
}
