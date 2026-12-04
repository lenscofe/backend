/**
 * Points the Telegram bot at this API and sets the "Shop" menu button to the Mini App.
 * Run once after the first deploy, and again whenever a domain changes:
 *   npm run bot:webhook  /  node dist/scripts/set-telegram-webhook.js
 */
import "../src/config/load-dotenv";
import { Api } from "grammy";

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const api_url = process.env.PUBLIC_API_URL?.replace(/\/$/, "");
  const miniapp = process.env.MINIAPP_URL?.replace(/\/$/, "");
  if (!token || !secret || !api_url || !miniapp) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, PUBLIC_API_URL and MINIAPP_URL are required",
    );
  }
  if (!api_url.startsWith("https://") || !miniapp.startsWith("https://")) {
    throw new Error("Telegram requires https:// for PUBLIC_API_URL and MINIAPP_URL");
  }

  const api = new Api(token);
  await api.setWebhook(`${api_url}/telegram/webhook`, {
    secret_token: secret,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  await api.setChatMenuButton({ menu_button: { type: "web_app", text: "Shop", web_app: { url: miniapp } } });
  await api.setMyCommands([
    { command: "start", description: "Open the LENS shop" },
    { command: "chatid", description: "Show this chat's ID" },
  ]);
  const info = await api.getWebhookInfo();
  console.log("✓ webhook set:", info.url);
  console.log("✓ menu button opens:", miniapp);
}

main().catch((err) => {
  console.error("✗", err);
  process.exit(1);
});
