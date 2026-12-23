import { bumpSessionVersion, findUserById } from "@/lib/users";
import { clearSessionCookie, cookieFromRequest, readSession } from "@/lib/session";

export async function POST(request: Request) {
  const session = readSession(cookieFromRequest(request));
  if (session) {
    const user = await findUserById(session.uid);
    if (user && user.sessionVersion === session.sv) {
      await bumpSessionVersion(user.id);
    }
  }
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": clearSessionCookie(),
    },
  });
}
