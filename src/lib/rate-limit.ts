/**
 * Fixed-window in-memory rate limiter for public endpoints (checkout, bulk form, login).
 *
 * Good enough for a single app instance. If LENS scales to several instances on AletCloud,
 * swap the Map for a shared store (Postgres or Redis) behind the same interface.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export function rateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
): { ok: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    lastSweep = now;
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfterSeconds: 0 };
}

/**
 * Client IP behind `hops` trusted proxies. Each proxy appends the address it received the
 * request from, so the entry `hops` places from the right was written by our outermost
 * proxy and can't be forged. Entries further left come from the client and are ignored.
 */
export function clientIp(headers: Headers, hops = 1): string {
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (hops > 0 && chain.length > 0) return chain[Math.max(0, chain.length - hops)]!;
  return headers.get("x-real-ip") || "unknown";
}
