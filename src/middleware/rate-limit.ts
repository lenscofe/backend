import { createMiddleware } from "hono/factory";
import { env } from "../env";
import { ApiError } from "../lib/errors";
import { clientIp, rateLimit } from "../lib/rate-limit";

/** Per-IP fixed-window limit for public write endpoints. */
export function limitByIp(name: string, limit: number, windowMs: number) {
  return createMiddleware(async (c, next) => {
    const result = rateLimit(`${name}:${clientIp(c.req.raw.headers, env.TRUSTED_PROXY_HOPS)}`, {
      limit,
      windowMs,
    });
    if (!result.ok) {
      c.header("Retry-After", String(result.retryAfterSeconds));
      throw new ApiError(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");
    }
    await next();
  });
}
