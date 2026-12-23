const WINDOW_MS = 60_000;
const MAX_WRITES = 30;
const MAX_KEYS = 500;
const CLEAN_EVERY_MS = 30_000;

const store = globalThis as unknown as {
  painelActionRate?: Map<string, number[]>;
  painelRateCleanedAt?: number;
};

function bucket(now: number): Map<string, number[]> {
  store.painelActionRate ??= new Map();
  if (!store.painelRateCleanedAt || now - store.painelRateCleanedAt >= CLEAN_EVERY_MS) {
    for (const [key, stamps] of store.painelActionRate) {
      const recent = stamps.filter((stamp) => now - stamp < WINDOW_MS);
      if (recent.length === 0) store.painelActionRate.delete(key);
      else store.painelActionRate.set(key, recent);
    }
    store.painelRateCleanedAt = now;
  }
  if (store.painelActionRate.size > MAX_KEYS) {
    const extra = store.painelActionRate.size - MAX_KEYS;
    const keys = [...store.painelActionRate.keys()].slice(0, extra);
    for (const key of keys) store.painelActionRate.delete(key);
  }
  return store.painelActionRate;
}

export function takeActionSlot(key: string, now = Date.now()): boolean {
  const map = bucket(now);
  const recent = (map.get(key) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= MAX_WRITES) {
    map.set(key, recent);
    return false;
  }
  recent.push(now);
  map.set(key, recent);
  return true;
}

export function loginFailuresExceeded(email: string, now = Date.now()): boolean {
  const map = bucket(now);
  const recent = (map.get(`login-email:${email}`) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  return recent.length >= MAX_WRITES;
}

export function recordLoginFailure(email: string, now = Date.now()): void {
  takeActionSlot(`login-email:${email}`, now);
}
