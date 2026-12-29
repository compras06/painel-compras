import { NextResponse } from "next/server";
import { cookieFromRequest, readSession } from "@/lib/session";
import { syncTokenMatches } from "@/lib/auth";

const PUBLIC_API = new Set(["/api/auth/login", "/api/auth/logout", "/api/auth/me", "/api/auth/cursor-sso"]);

export function proxy(request: Request) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path.startsWith("/_next") || path === "/favicon.ico" || path === "/login") {
    return NextResponse.next();
  }

  if (path.startsWith("/api/")) {
    if (PUBLIC_API.has(path)) return NextResponse.next();
    if ((path === "/api/sync" || path === "/api/sync-legacy") && request.method === "POST" && syncTokenMatches(request)) {
      return NextResponse.next();
    }
    if (path === "/api/actions/pending" && request.method === "GET" && syncTokenMatches(request)) {
      return NextResponse.next();
    }
    if (path === "/api/actions/ack" && request.method === "POST" && syncTokenMatches(request)) {
      return NextResponse.next();
    }
    if (!readSession(cookieFromRequest(request))) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return NextResponse.next();
  }

  if (!readSession(cookieFromRequest(request))) {
    const login = new URL("/login", url.origin);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
