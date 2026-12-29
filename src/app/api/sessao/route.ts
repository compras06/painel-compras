import { requireViewer } from "@/lib/auth";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return Response.json(
    { usuario: viewer.name, email: viewer.email, local: false },
    { headers: { "cache-control": "private, no-store" } },
  );
}
