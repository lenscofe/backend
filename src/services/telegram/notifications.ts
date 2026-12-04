import { eq } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { db } from "../../db";
import { log } from "../../lib/logger";
import { bulkRequests, orders } from "../../db/schema";
import { env } from "../../env";
import { getOrderDetail } from "../orders";
import { telegramApi, staffChatId } from "./api";
import { customerStatusText, escapeHtml, staffOrderKeyboard, staffOrderText } from "./messages";

/**
 * All notifications are best-effort: they log failures and never throw,
 * because they run after the HTTP response and must not affect the order itself.
 */
async function safely(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    log.error(`telegram ${label} failed`, { err });
  }
}

export async function notifyStaffNewOrder(orderId: string): Promise<void> {
  const api = telegramApi();
  const chatId = staffChatId();
  if (!api || chatId === null) return;
  await safely(`staff notification for ${orderId}`, async () => {
    const order = await getOrderDetail(orderId);
    if (!order) return;
    const msg = await api.sendMessage(chatId, staffOrderText(order, env.ADMIN_URL), {
      parse_mode: "HTML",
      reply_markup: staffOrderKeyboard(order),
      link_preview_options: { is_disabled: true },
    });
    await db.update(orders).set({ staffMessageId: msg.message_id }).where(eq(orders.id, orderId));
  });
}

/** Keeps the staff-group card in sync with the order's current status and buttons. */
export async function refreshStaffOrderMessage(orderId: string): Promise<void> {
  const api = telegramApi();
  const chatId = staffChatId();
  if (!api || chatId === null) return;
  await safely(`staff message refresh for ${orderId}`, async () => {
    const order = await getOrderDetail(orderId);
    if (!order?.staffMessageId) return;
    await api.editMessageText(chatId, order.staffMessageId, staffOrderText(order, env.ADMIN_URL), {
      parse_mode: "HTML",
      reply_markup: staffOrderKeyboard(order),
      link_preview_options: { is_disabled: true },
    });
  });
}

/** Status update in the customer's private chat (only for customers who ordered via Telegram). */
export async function notifyCustomerStatus(orderId: string): Promise<void> {
  const api = telegramApi();
  if (!api) return;
  await safely(`customer notification for ${orderId}`, async () => {
    const order = await getOrderDetail(orderId);
    const chatId = order?.customer.telegramUserId;
    if (!order || !chatId) return;
    await api.sendMessage(chatId, customerStatusText(order), {
      parse_mode: "HTML",
      reply_markup: new InlineKeyboard().url("View order", `${env.WEB_URL}/order/${order.code}`),
    });
  });
}

export async function notifyStaffBulkRequest(id: string): Promise<void> {
  const api = telegramApi();
  const chatId = staffChatId();
  if (!api || chatId === null) return;
  await safely(`bulk request notification for ${id}`, async () => {
    const r = await db.query.bulkRequests.findFirst({ where: eq(bulkRequests.id, id) });
    if (!r) return;
    const text = [
      `📦 <b>New bulk request</b>`,
      `${escapeHtml(r.businessName)} · <b>${r.quantityKg} kg</b>${r.coffeePreference ? ` · ${escapeHtml(r.coffeePreference)}` : ""}`,
      `📞 ${escapeHtml(r.phone)}${r.contactName ? ` (${escapeHtml(r.contactName)})` : ""}`,
      r.notes ? `📝 ${escapeHtml(r.notes)}` : "",
      `<a href="${env.ADMIN_URL}/bulk">open in admin</a>`,
    ]
      .filter(Boolean)
      .join("\n");
    await api.sendMessage(chatId, text, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  });
}
