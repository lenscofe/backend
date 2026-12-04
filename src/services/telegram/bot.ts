import { Bot, InlineKeyboard } from "grammy";
import { env, telegramOnline } from "../../env";
import { ORDER_STATUSES, type OrderStatus } from "../../lib/orders/status";
import { changeOrderStatus, OrderError } from "../orders";
import { log } from "../../lib/logger";
import { staffChatId } from "./api";

let bot: Bot | null = null;

/**
 * The LENS bot (webhook mode). Handlers:
 *  /start   → welcome + button that opens the Mini App
 *  /chatid  → prints the chat ID (used once to configure TELEGRAM_STAFF_CHAT_ID)
 *  st:<orderId>:<status> callback → staff advance orders from the staff group
 */
export function getBot(): Bot | null {
  if (!telegramOnline) return null;
  if (bot) return bot;

  const b = new Bot(env.TELEGRAM_BOT_TOKEN!);
  const miniAppUrl = env.MINIAPP_URL;

  b.command("start", async (ctx) => {
    if (ctx.chat.type !== "private") return;
    await ctx.reply(
      "Welcome to <b>LENS</b>. Freshly roasted Ethiopian whole beans.\n\nTap below to shop. Order updates will arrive right here in this chat.",
      { parse_mode: "HTML", reply_markup: new InlineKeyboard().webApp("Open the shop", miniAppUrl) },
    );
  });

  b.command("chatid", async (ctx) => {
    await ctx.reply(`Chat ID: <code>${ctx.chat.id}</code>`, { parse_mode: "HTML" });
  });

  b.callbackQuery(/^st:([0-9a-f-]{36}):([a-z_]+)$/, async (ctx) => {
    const staffChat = staffChatId();
    if (staffChat === null || ctx.chat?.id !== staffChat) {
      await ctx.answerCallbackQuery({ text: "Not allowed here.", show_alert: true });
      return;
    }
    const [, orderId, status] = ctx.match;
    if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
      await ctx.answerCallbackQuery({ text: "Unknown action." });
      return;
    }
    try {
      await changeOrderStatus(orderId, status as OrderStatus, { source: "telegram-staff" });
      await ctx.answerCallbackQuery({ text: "Updated ✓" });
    } catch (err) {
      const text = err instanceof OrderError ? err.message : "Something went wrong.";
      if (!(err instanceof OrderError)) log.error("bot status change failed", { err });
      await ctx.answerCallbackQuery({ text, show_alert: true });
    }
  });

  b.catch((err) => log.error("bot unhandled error", { err: err.error }));
  bot = b;
  return b;
}
