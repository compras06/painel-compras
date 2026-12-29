import { bumpSessionVersion, findUserById } from "@/lib/users";
import { clearSessionCookie, cookieFromRequest, readSession } from "@/lib/session";

export async function GET(request: Request) {
  const session = readSession(cookieFromRequest(request));
  if (session) {
    const user = await findUserById(session.uid);
    if (user && user.sessionVersion === session.sv) await bumpSessionVersion(user.id);
  }
  return new Response(null, {
    status: 302,
    headers: {
      location: "/login",
      "set-cookie": clearSessionCookie(),
      "cache-control": "private, no-store",
    },
  });
}
