import Redis from "ioredis";

const DEFAULT_KEY_PREFIX = "tws_cal:";

function getKeyPrefix(): string {
  const configured = process.env.REDIS_KEY_PREFIX?.trim();
  if (configured) {
    return configured.endsWith(":") ? configured : `${configured}:`;
  }
  const envPrefix = process.env.REDIS_ENV_PREFIX?.trim();
  if (envPrefix) {
    return `${DEFAULT_KEY_PREFIX}${envPrefix}:`;
  }
  return DEFAULT_KEY_PREFIX;
}

export function isRedisEnabled(): boolean {
  const enabled = process.env.REDIS_ENABLED?.trim().toLowerCase();
  if (enabled === "false" || enabled === "0" || enabled === "no") return false;
  const disabled = process.env.DISABLE_REDIS?.trim().toLowerCase();
  if (disabled === "true" || disabled === "1" || disabled === "yes") return false;
  return true;
}

let ioredisClient: Redis | null = null;
let ioredisUrlUsed = "";

function getUpstashConfig(): { url: string; token: string } | null {
  if (!isRedisEnabled()) return null;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    return { url, token };
  }
  return null;
}

function getIoRedisClient(): Redis | null {
  if (!isRedisEnabled()) return null;
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;

  if (ioredisClient && ioredisUrlUsed === url) {
    return ioredisClient;
  }

  if (ioredisClient) {
    ioredisClient.disconnect();
  }

  try {
    ioredisUrlUsed = url;
    ioredisClient = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    ioredisClient.on("error", () => {
      // Silently allow callers to fall back to in-memory stores
    });
    return ioredisClient;
  } catch {
    ioredisClient = null;
    return null;
  }
}

async function upstashCommand<T = unknown>(command: Array<string | number>): Promise<T | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;

  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Upstash REST error ${res.status}`);
  }

  const data = (await res.json()) as { result?: T; error?: string };
  if (data.error) {
    throw new Error(data.error);
  }
  return data.result ?? null;
}

export function prefixRedisKey(key: string): string {
  const prefix = getKeyPrefix();
  return key.startsWith(prefix) ? key : `${prefix}${key}`;
}

export function hasRedisConfigured(): "upstash" | "ioredis" | null {
  if (!isRedisEnabled()) return null;
  if (getUpstashConfig()) return "upstash";
  if (process.env.REDIS_URL?.trim()) return "ioredis";
  return null;
}

export async function redisGet(key: string): Promise<string | null> {
  const fullKey = prefixRedisKey(key);
  if (getUpstashConfig()) {
    return upstashCommand<string | null>(["GET", fullKey]);
  }
  const client = getIoRedisClient();
  if (!client) return null;
  return client.get(fullKey);
}

export async function redisSet(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const fullKey = prefixRedisKey(key);
  if (getUpstashConfig()) {
    await upstashCommand(["SET", fullKey, value, "EX", ttlSeconds]);
    return true;
  }
  const client = getIoRedisClient();
  if (!client) return false;
  await client.set(fullKey, value, "EX", ttlSeconds);
  return true;
}

export async function redisDel(key: string): Promise<void> {
  const fullKey = prefixRedisKey(key);
  if (getUpstashConfig()) {
    await upstashCommand(["DEL", fullKey]);
    return;
  }
  const client = getIoRedisClient();
  if (client) {
    await client.del(fullKey);
  }
}

export async function redisIncrWithWindow(
  key: string,
  windowSeconds: number
): Promise<{ count: number; ttlSeconds: number } | null> {
  const fullKey = prefixRedisKey(key);

  if (getUpstashConfig()) {
    const count = Number((await upstashCommand<number>(["INCR", fullKey])) ?? 1);
    if (count === 1) {
      await upstashCommand(["EXPIRE", fullKey, windowSeconds]);
    }
    const ttl = Number((await upstashCommand<number>(["TTL", fullKey])) ?? windowSeconds);
    return { count, ttlSeconds: ttl > 0 ? ttl : windowSeconds };
  }

  const client = getIoRedisClient();
  if (!client) return null;
  const count = await client.incr(fullKey);
  if (count === 1) {
    await client.expire(fullKey, windowSeconds);
  }
  const ttl = await client.ttl(fullKey);
  return { count, ttlSeconds: ttl > 0 ? ttl : windowSeconds };
}

export async function redisPing(): Promise<{
  connected: boolean;
  mode: "upstash" | "ioredis" | "memory";
}> {
  const mode = hasRedisConfigured();
  if (!mode) return { connected: false, mode: "memory" };

  try {
    if (mode === "upstash") {
      const pong = await upstashCommand<string>(["PING"]);
      return { connected: pong === "PONG", mode: "upstash" };
    }
    const client = getIoRedisClient();
    if (!client) return { connected: false, mode: "memory" };
    const pong = await client.ping();
    return { connected: pong === "PONG", mode: "ioredis" };
  } catch {
    return { connected: false, mode };
  }
}

