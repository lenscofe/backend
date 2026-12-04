import { createMiddleware } from "hono/factory";
import { env } from "../env";
import { ApiError } from "../lib/errors";
import { rateLimit } from "../lib/rate-limit";
import { InitDataError, verifyInitData, type TelegramUser } from "../lib/telegram/init-data";

export type TelegramEnv = { Variables: { tgUser: TelegramUser } };

/**
 * Mini App authentication. The client sends `Authorization: tma <initData>`; we verify Telegram's
 * HMAC signature with the bot token and reject data older than 24 hours. The user identity is
 * taken only from verified data. Also rate limits per Telegram user.
 */
export const requireTelegramUser = createMiddleware<TelegramEnv>(async (c, next) => {
  if (!env.TELEGRAM_BOT_TOKEN)
    throw new ApiError(503, "not_configured", "Telegram ordering is not configured.");
  const [scheme, initData] = (c.req.header("authorization") ?? "").split(" ");
  if (scheme !== "tma" || !initData) {
    throw new ApiError(401, "unauthorized", "Open this page from the LENS bot in Telegram.");
  }
  let user: TelegramUser;
  try {
    user = verifyInitData(initData, env.TELEGRAM_BOT_TOKEN).user;
  } catch (err) {
    const expired = err instanceof InitDataError && err.code === "expired";
    throw new ApiError(
      401,
      "unauthorized",
      expired
        ? "Your session expired. Close and reopen the shop."
        : "Could not verify your Telegram session.",
    );
  }
  const limited = rateLimit(`tg:${user.id}`, { limit: 30, windowMs: 60_000 });
  if (!limited.ok) {
    c.header("Retry-After", String(limited.retryAfterSeconds));
    throw new ApiError(429, "rate_limited", "Too many attempts. Please wait a moment.");
  }
  c.set("tgUser", user);
  await next();
});
