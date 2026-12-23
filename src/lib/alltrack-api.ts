const ALLTRACK_URL = "https://cxtynoltlutyznpxsajs.supabase.co/functions/v1/grok-purchasing-api";
const PAGE_SIZE = 500;
const MAX_PAGES = 40;

export type AlltrackRemoteItem = Record<string, unknown>;

export function alltrackConfigured(): boolean {
  return (process.env.ALLTRACK_API_TOKEN?.trim() ?? "") !== "";
}

export async function listAlltrackItems(): Promise<AlltrackRemoteItem[]> {
  const token = process.env.ALLTRACK_API_TOKEN?.trim() ?? "";
  if (!token) {
    throw new Error("ALLTRACK_API_TOKEN ainda não está configurado.");
  }

  const byId = new Map<string, AlltrackRemoteItem>();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const offset = page * PAGE_SIZE;
    const payload = await fetchPage(token, PAGE_SIZE, offset);
    const items = extractItems(payload);
    if (items.length === 0) break;
    for (const item of items) {
      const id = itemId(item);
      if (!id) continue;
      byId.set(id, item);
    }
    if (items.length < PAGE_SIZE) break;
  }
  return [...byId.values()];
}

async function fetchPage(token: string, limit: number, offset: number): Promise<unknown> {
  const response = await fetch(ALLTRACK_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-integration-token": token,
    },
    body: JSON.stringify({ action: "list_items", limit, offset }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? (JSON.parse(text) as unknown) : null;
  } catch {
    throw new Error("A API do Alltrack devolveu uma resposta inválida.");
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Alltrack respondeu ${response.status}.`;
    throw new Error(message);
  }
  return payload;
}

function extractItems(payload: unknown): AlltrackRemoteItem[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of ["items", "data", "results", "rows"]) {
    const value = payload[key];
    if (Array.isArray(value)) return value.filter(isRecord);
    if (isRecord(value)) {
      for (const nested of ["items", "data", "results", "rows"]) {
        const inner = value[nested];
        if (Array.isArray(inner)) return inner.filter(isRecord);
      }
    }
  }
  return [];
}

function itemId(item: AlltrackRemoteItem): string | null {
  for (const key of ["id", "item_id", "itemId", "code", "codigo"]) {
    const value = item[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function isRecord(value: unknown): value is AlltrackRemoteItem {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
