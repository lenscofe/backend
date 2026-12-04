import { createRoute, z } from "@hono/zod-openapi";
import { webhookCallback } from "grammy";
import { Hono, type Context } from "hono";
import { env, isProd } from "../env";
import { ApiError } from "../lib/errors";
import { signInitData } from "../lib/telegram/init-data";
import { checkoutSchema } from "../lib/validation";
import { requireTelegramUser, type TelegramEnv } from "../middleware/telegram";
import { body, errors, iso, json, router } from "../openapi/route";
import { CustomerOrderSummarySchema, PlacedOrderSchema } from "../openapi/schemas";
import { listTelegramCustomerOrders, placeOrder } from "../services/orders";
import { getBot } from "../services/telegram/bot";
import { toApiError } from "./order-errors";

/* ── Mini App API (/v1/tg) ─────────────────────────────── */

export const miniAppRoutes = router<TelegramEnv>();
const tags = ["Mini App"];
const security = [{ TelegramInitData: [] }];

miniAppRoutes.use("/orders", requireTelegramUser);

miniAppRoutes.openapi(
  createRoute({
    method: "post",
    path: "/orders",
    tags,
    security,
    summary: "Place an order as the verified Telegram user",
    request: body(checkoutSchema),
    responses: { 200: json(PlacedOrderSchema), ...errors(401, 409, 422, 429, 503) },
  }),
  async (c) => {
    const user = c.var.tgUser;
    try {
      const order = await placeOrder(c.req.valid("json"), {
        channel: "telegram",
        telegram: { userId: user.id, username: user.username },
      });
      return c.json({ code: order.code, totalCents: order.totalCents, duplicate: order.duplicate }, 200);
    } catch (err) {
      throw toApiError(err);
    }
  },
);

miniAppRoutes.openapi(
  createRoute({
    method: "get",
    path: "/orders",
    tags,
    security,
    summary: "The Telegram user's recent orders",
    responses: {
      200: json(z.object({ orders: z.array(CustomerOrderSummarySchema) })),
      ...errors(401, 429, 503),
    },
  }),
  async (c) => {
    const orders = await listTelegramCustomerOrders(c.var.tgUser.id);
    return c.json({ orders: orders.map((o) => ({ ...o, createdAt: iso(o.createdAt) })) }, 200);
  },
);

/**
 * DEVELOPMENT ONLY: signed initData for a fake user, so the Mini App can be tried in a normal
 * browser. Not registered in production.
 */
if (!isProd) {
  miniAppRoutes.get("/dev-init", (c) => {
    if (!env.TELEGRAM_BOT_TOKEN) throw new ApiError(503, "not_configured", "Set TELEGRAM_BOT_TOKEN in .env");
    const initData = signInitData(
      {
        auth_date: String(Math.floor(Date.now() / 1000)),
        query_id: "dev",
        user: JSON.stringify({
          id: 100000001,
          first_name: "Dev",
          username: "lens_dev",
          allows_write_to_pm: true,
        }),
      },
      env.TELEGRAM_BOT_TOKEN,
    );
    return c.json({ initData });
  });
}

/* ── Bot webhook (/telegram/webhook) ───────────────────── */

/**
 * grammY rejects requests whose X-Telegram-Bot-Api-Secret-Token header doesn't match
 * TELEGRAM_WEBHOOK_SECRET, so only Telegram can call this.
 */
export const telegramWebhook = new Hono();
let handleUpdate: ((c: Context) => Promise<Response>) | null = null;
telegramWebhook.post("/webhook", (c) => {
  const bot = getBot();
  if (!bot || !env.TELEGRAM_WEBHOOK_SECRET) {
    throw new ApiError(503, "not_configured", "Telegram bot not configured");
  }
  handleUpdate ??= webhookCallback(bot, "hono", {
    secretToken: env.TELEGRAM_WEBHOOK_SECRET,
    onTimeout: "return",
    timeoutMilliseconds: 9_000,
  });
  return handleUpdate(c);
});
