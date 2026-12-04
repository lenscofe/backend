import { Api } from "grammy";
import { env, telegramOnline } from "../../env";

let api: Api | null = null;

/** Telegram Bot API client, or null when the bot is not configured (or offline in local dev). */
export function telegramApi(): Api | null {
  if (!telegramOnline) return null;
  api ??= new Api(env.TELEGRAM_BOT_TOKEN!);
  return api;
}

export function staffChatId(): number | null {
  const id = env.TELEGRAM_STAFF_CHAT_ID;
  return id && /^-?\d+$/.test(id) ? Number(id) : null;
}
