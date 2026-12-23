import { clearSessionCookie } from "@/lib/session";

export async function POST() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": clearSessionCookie(),
    },
  });
}
