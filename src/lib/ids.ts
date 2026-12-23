import type { Scope } from "./types";

export function internalId(scope: Scope, id: string): string {
  return id.startsWith(`${scope}:`) ? id : `${scope}:${id}`;
}

export function publicId(scope: Scope, id: string | null): string | null {
  if (!id) return null;
  const prefix = `${scope}:`;
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

export function publicIdRequired(scope: Scope, id: string): string {
  return publicId(scope, id) ?? id;
}
