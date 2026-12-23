const WINDOW_MS = 60_000;
const MAX_WRITES = 30;

const store = globalThis as unknown as { painelActionRate?: Map<string, number[]> };

export function takeActionSlot(key: string, now = Date.now()): boolean {
  store.painelActionRate ??= new Map();
  const recent = (store.painelActionRate.get(key) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= MAX_WRITES) {
    store.painelActionRate.set(key, recent);
    return false;
  }
  recent.push(now);
  store.painelActionRate.set(key, recent);
  return true;
}
