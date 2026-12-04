import type { Fulfillment } from "./status";

export interface PricedLine {
  variantId: string;
  unitPriceCents: number;
  quantity: number;
}

export interface PricingRules {
  deliveryFeeCents: number;
  /** 0 disables free delivery. */
  freeDeliveryThresholdCents: number;
}

export interface OrderTotals {
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
}

/**
 * Computes order totals from server-side prices only.
 * Client-sent prices are never trusted: the caller loads unit prices from the database.
 */
export function computeTotals(
  lines: PricedLine[],
  fulfillment: Fulfillment,
  rules: PricingRules,
): OrderTotals {
  if (lines.length === 0) throw new Error("Order must contain at least one item");
  let subtotal = 0;
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new Error(`Invalid quantity for ${line.variantId}`);
    }
    if (!Number.isInteger(line.unitPriceCents) || line.unitPriceCents < 0) {
      throw new Error(`Invalid price for ${line.variantId}`);
    }
    subtotal += line.unitPriceCents * line.quantity;
  }
  const freeDelivery = rules.freeDeliveryThresholdCents > 0 && subtotal >= rules.freeDeliveryThresholdCents;
  const deliveryFee = fulfillment === "delivery" && !freeDelivery ? rules.deliveryFeeCents : 0;
  return { subtotalCents: subtotal, deliveryFeeCents: deliveryFee, totalCents: subtotal + deliveryFee };
}

/** Merges duplicate variant lines (e.g. the same bag added twice). */
export function mergeLines<T extends { variantId: string; quantity: number }>(lines: T[]): T[] {
  const map = new Map<string, T>();
  for (const l of lines) {
    const existing = map.get(l.variantId);
    map.set(l.variantId, existing ? { ...existing, quantity: existing.quantity + l.quantity } : { ...l });
  }
  return [...map.values()];
}
