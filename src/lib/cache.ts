import { hasRedisConfigured, redisDel, redisGet, redisSet } from "@/lib/redis";

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

const memoryStore = new Map<string, MemoryEntry>();

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (hasRedisConfigured()) {
    try {
      const raw = await redisGet(key);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      // Fall back to memory store
    }
  }

  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryStore.delete(key);
    return null;
  }
  return JSON.parse(entry.value) as T;
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds = 60): Promise<void> {
  const serialized = JSON.stringify(value);
  if (hasRedisConfigured()) {
    try {
      const stored = await redisSet(key, serialized, ttlSeconds);
      if (stored) return;
    } catch {
      // Fall back to memory store
    }
  }

  memoryStore.set(key, {
    value: serialized,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

export async function cacheDelete(key: string): Promise<void> {
  if (hasRedisConfigured()) {
    try {
      await redisDel(key);
    } catch {
      // Ignore
    }
  }
  memoryStore.delete(key);
}

export async function getShellBrandingVersion(scopeKey: string): Promise<string> {
  return (await cacheGet<string>(`shell:brand:ver:${scopeKey}`)) ?? "0";
}

export async function invalidateShellBrandingCache(scopeKey: string): Promise<void> {
  await cacheSet(`shell:brand:ver:${scopeKey}`, `${Date.now()}`, 86400);
}
