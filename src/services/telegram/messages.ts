import { InlineKeyboard } from "grammy";
import { formatEtb, formatGrams } from "../../lib/money";
import { ACTION_LABEL, CUSTOMER_MESSAGE, isFinal, nextStatus, STATUS_LABEL } from "../../lib/orders/status";
import type { OrderDetail } from "../orders";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const STATUS_ICON: Record<string, string> = {
  new: "🟠",
  confirmed: "🔵",
  packing: "🟡",
  out_for_delivery: "🛵",
  ready_for_pickup: "🛍",
  completed: "✅",
  cancelled: "✖️",
};

/** Order card posted in the staff group. Uses Telegram HTML formatting. */
export function staffOrderText(order: OrderDetail, adminUrl: string): string {
  const items = order.items
    .map((i) => `• ${i.quantity} × ${escapeHtml(i.productName)} ${formatGrams(i.sizeGrams)}`)
    .join("\n");
  const where =
    order.fulfillment === "delivery"
      ? `🛵 Delivery: ${escapeHtml(order.deliveryAddress ?? "")}`
      : "🏪 Pickup at the shop";
  return [
    `${STATUS_ICON[order.status] ?? ""} <b>${order.code}</b> · ${STATUS_LABEL[order.status]}`,
    "",
    items,
    "",
    `<b>${formatEtb(order.totalCents)}</b> · pay on ${order.fulfillment === "delivery" ? "delivery" : "pickup"}`,
    where,
    `👤 ${escapeHtml(order.customer.name)} · ${escapeHtml(order.customer.phone)}${order.customer.telegramUsername ? ` · @${escapeHtml(order.customer.telegramUsername)}` : ""}`,
    order.notes ? `📝 ${escapeHtml(order.notes)}` : "",
    `via ${order.channel === "telegram" ? "Telegram" : "website"} · <a href="${adminUrl}/orders/${order.id}">open in admin</a>`,
  ]
    .filter((l, i, arr) => l !== "" || arr[i - 1] !== "")
    .join("\n");
}

/** Next-step button plus cancel, while the order is open. */
export function staffOrderKeyboard(order: Pick<OrderDetail, "id" | "status" | "fulfillment">) {
  if (isFinal(order.status)) return undefined;
  const next = nextStatus(order.status, order.fulfillment);
  const kb = new InlineKeyboard();
  if (next) kb.text(`→ ${ACTION_LABEL[next]}`, `st:${order.id}:${next}`);
  kb.text("Cancel", `st:${order.id}:cancelled`);
  return kb;
}

export function customerStatusText(order: OrderDetail): string {
  const base = CUSTOMER_MESSAGE[order.status];
  return `<b>LENS · ${order.code}</b>\n${escapeHtml(base)}`;
}
