import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "painel_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type SessionPayload = {
  uid: string;
  exp: number;
  sv: number;
};

export function sessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() ?? "";
}

export function adminEmail(): string {
  return (process.env.PAINEL_ADMIN_EMAIL?.trim() || "compras06@grupoalltech.com.br").toLowerCase();
}

export function adminPasswordConfigured(): boolean {
  return (process.env.PAINEL_ADMIN_PASSWORD?.trim() ?? "") !== "" && sessionSecret() !== "";
}

export function sessionReady(): boolean {
  return sessionSecret() !== "";
}

export function signSession(uid: string, sessionVersion: number, now = Date.now()): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload: SessionPayload = { uid, exp: now + MAX_AGE_SECONDS * 1000, sv: sessionVersion };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function readSession(token: string | undefined, now = Date.now()): SessionPayload | null {
  const secret = sessionSecret();
  if (!secret || !token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.uid || typeof payload.exp !== "number" || payload.exp <= now) return null;
    if (typeof payload.sv !== "number") return null;
    return payload;
  } catch {
    return null;
  }
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function cookieFromRequest(request: Request): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=");
  }
  return undefined;
}
