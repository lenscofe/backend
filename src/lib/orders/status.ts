/**
 * Order lifecycle — the single source of truth used by the admin, the Telegram staff buttons
 * and the customer status page.
 *
 *   delivery: new → confirmed → packing → out_for_delivery → completed
 *   pickup:   new → confirmed → packing → ready_for_pickup → completed
 *   any non-final status → cancelled
 */

export const ORDER_STATUSES = [
  "new",
  "confirmed",
  "packing",
  "out_for_delivery",
  "ready_for_pickup",
  "completed",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Fulfillment = "delivery" | "pickup";

const FLOW: Record<Fulfillment, OrderStatus[]> = {
  delivery: ["new", "confirmed", "packing", "out_for_delivery", "completed"],
  pickup: ["new", "confirmed", "packing", "ready_for_pickup", "completed"],
};

export function isFinal(status: OrderStatus): boolean {
  return status === "completed" || status === "cancelled";
}

export function statusFlow(fulfillment: Fulfillment): readonly OrderStatus[] {
  return FLOW[fulfillment];
}

/** The next forward step, or null when the order is finished. */
export function nextStatus(current: OrderStatus, fulfillment: Fulfillment): OrderStatus | null {
  const flow = FLOW[fulfillment];
  const i = flow.indexOf(current);
  if (i === -1 || i === flow.length - 1) return null;
  return flow[i + 1];
}

export function canTransition(from: OrderStatus, to: OrderStatus, fulfillment: Fulfillment): boolean {
  if (isFinal(from)) return false;
  if (to === "cancelled") return true;
  return nextStatus(from, fulfillment) === to;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  packing: "Packing",
  out_for_delivery: "Out for delivery",
  ready_for_pickup: "Ready for pickup",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** Label for the staff button that moves an order *into* the given status. */
export const ACTION_LABEL: Record<OrderStatus, string> = {
  new: "",
  confirmed: "Confirm order",
  packing: "Start packing",
  out_for_delivery: "Send out",
  ready_for_pickup: "Mark ready",
  completed: "Mark completed",
  cancelled: "Cancel order",
};

/** What the customer is told when their order reaches a status. */
export const CUSTOMER_MESSAGE: Record<OrderStatus, string> = {
  new: "We received your order.",
  confirmed: "Your order is confirmed.",
  packing: "We're packing your beans.",
  out_for_delivery: "Your order is on its way.",
  ready_for_pickup: "Your order is ready for pickup.",
  completed: "Order completed. Enjoy your coffee!",
  cancelled: "Your order was cancelled. Contact us if this is unexpected.",
};
