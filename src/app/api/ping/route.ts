export async function GET() {
  return Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
}
