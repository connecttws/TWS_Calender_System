import type { NextRequest } from "next/server";
import { hasRedisConfigured, redisIncrWithWindow } from "@/lib/redis";

interface MemoryBucket {
  count: number;
  resetAtMs: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (hasRedisConfigured()) {
    try {
      const res = await redisIncrWithWindow(key, windowSeconds);
      if (res) {
        return {
          allowed: res.count <= limit,
          remaining: Math.max(0, limit - res.count),
          retryAfterSeconds: res.ttlSeconds,
        };
      }
    } catch {
      // Fall back to memory bucket
    }
  }

  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || now >= existing.resetAtMs) {
    memoryBuckets.set(key, { count: 1, resetAtMs: now + windowSeconds * 1000 });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: windowSeconds };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
  return {
    allowed: existing.count <= limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds,
  };
}

export function clearInMemoryRateLimitsForTest(): void {
  memoryBuckets.clear();
}
