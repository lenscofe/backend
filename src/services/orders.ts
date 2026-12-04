import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { runInBackground } from "../lib/background";
import { db, type Tx } from "../db";
import { customers, orderEvents, orderItems, orders, products, productVariants } from "../db/schema";
import { generateOrderCode } from "../lib/orders/code";
import { computeTotals, mergeLines } from "../lib/orders/pricing";
import { canTransition, type OrderStatus } from "../lib/orders/status";
import type { CheckoutInput } from "../lib/validation";
import { revalidateWeb, TAGS } from "./revalidate";
import { readShopSettings } from "./content";
import { isUniqueViolation } from "../lib/db-errors";
import {
  notifyCustomerStatus,
  notifyStaffNewOrder,
  refreshStaffOrderMessage,
} from "./telegram/notifications";

export class OrderError extends Error {
  constructor(
    message: string,
    readonly code: "closed" | "unavailable" | "out_of_stock" | "invalid_transition" | "not_found",
  ) {
    super(message);
    this.name = "OrderError";
  }
}

export interface PlaceOrderContext {
  channel: "website" | "telegram";
  telegram?: { userId: number; username?: string };
}

export interface PlacedOrder {
  id: string;
  code: string;
  totalCents: number;
  duplicate: boolean;
}

/**
 * Places an order atomically:
 *  1. Idempotency: the same key always returns the same order (safe to retry).
 *  2. Prices are loaded from the database, never taken from the client.
 *  3. Stock is decremented with a conditional UPDATE, so two customers can't buy the last bag.
 *  4. Staff are notified on Telegram after the response is sent; a Telegram outage never blocks orders.
 */
export async function placeOrder(input: CheckoutInput, ctx: PlaceOrderContext): Promise<PlacedOrder> {
  const settings = await readShopSettings();
  if (!settings.acceptingOrders) {
    throw new OrderError("We're not taking online orders right now. Please call or message us.", "closed");
  }

  const existing = await findByIdempotencyKey(input.idempotencyKey);
  if (existing) return { ...existing, duplicate: true };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const placed = await db.transaction((tx) => insertOrder(tx, input, ctx, settings));
      // Stock changed: refresh "sold out" labels in the background (stale-while-revalidate).
      revalidateWeb(TAGS.catalog);
      runInBackground("staff new-order notification", () => notifyStaffNewOrder(placed.id));
      return { ...placed, duplicate: false };
    } catch (err) {
      if (isUniqueViolation(err, "orders_idempotency_key_uq")) {
        const again = await findByIdempotencyKey(input.idempotencyKey);
        if (again) return { ...again, duplicate: true };
      }
      if (isUniqueViolation(err, "orders_code_uq")) continue; // astronomically rare: new code, retry
      throw err;
    }
  }
  throw new Error("Could not allocate an order code");
}

async function findByIdempotencyKey(key: string) {
  const row = await db.query.orders.findFirst({
    where: eq(orders.idempotencyKey, key),
    columns: { id: true, code: true, totalCents: true },
  });
  return row ?? null;
}

async function insertOrder(
  tx: Tx,
  input: CheckoutInput,
  ctx: PlaceOrderContext,
  settings: Awaited<ReturnType<typeof readShopSettings>>,
): Promise<Omit<PlacedOrder, "duplicate">> {
  const lines = mergeLines(input.items);

  const variants = await tx
    .select({
      id: productVariants.id,
      sizeGrams: productVariants.sizeGrams,
      priceCents: productVariants.priceCents,
      variantActive: productVariants.isActive,
      productActive: products.isActive,
      productName: products.name,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      inArray(
        productVariants.id,
        lines.map((l) => l.variantId),
      ),
    );

  const byId = new Map(variants.map((v) => [v.id, v]));
  for (const line of lines) {
    const v = byId.get(line.variantId);
    if (!v || !v.variantActive || !v.productActive) {
      throw new OrderError("One of the coffees in your bag is no longer available.", "unavailable");
    }
  }

  // Conditional decrement: succeeds only if enough stock remains at this instant.
  for (const line of lines) {
    const updated = await tx
      .update(productVariants)
      .set({ stock: sql`${productVariants.stock} - ${line.quantity}` })
      .where(and(eq(productVariants.id, line.variantId), gte(productVariants.stock, line.quantity)))
      .returning({ id: productVariants.id });
    if (updated.length === 0) {
      const v = byId.get(line.variantId)!;
      throw new OrderError(`Sorry, ${v.productName} (${v.sizeGrams}g) just sold out.`, "out_of_stock");
    }
  }

  const totals = computeTotals(
    lines.map((l) => ({
      variantId: l.variantId,
      quantity: l.quantity,
      unitPriceCents: byId.get(l.variantId)!.priceCents,
    })),
    input.fulfillment,
    {
      deliveryFeeCents: settings.deliveryFeeCents,
      freeDeliveryThresholdCents: settings.freeDeliveryThresholdCents,
    },
  );

  const customerId = await upsertCustomer(tx, input, ctx);

  const [order] = await tx
    .insert(orders)
    .values({
      code: generateOrderCode(),
      idempotencyKey: input.idempotencyKey,
      customerId,
      channel: ctx.channel,
      fulfillment: input.fulfillment,
      deliveryAddress: input.fulfillment === "delivery" ? input.deliveryAddress : null,
      notes: input.notes || null,
      ...totals,
    })
    .returning({ id: orders.id, code: orders.code, totalCents: orders.totalCents });

  await tx.insert(orderItems).values(
    lines.map((l) => {
      const v = byId.get(l.variantId)!;
      return {
        orderId: order.id,
        variantId: l.variantId,
        productName: v.productName,
        sizeGrams: v.sizeGrams,
        unitPriceCents: v.priceCents,
        quantity: l.quantity,
      };
    }),
  );

  await tx.insert(orderEvents).values({ orderId: order.id, toStatus: "new", source: ctx.channel });
  return order;
}

async function upsertCustomer(tx: Tx, input: CheckoutInput, ctx: PlaceOrderContext): Promise<string> {
  if (ctx.telegram) {
    const [row] = await tx
      .insert(customers)
      .values({
        name: input.name,
        phone: input.phone,
        telegramUserId: ctx.telegram.userId,
        telegramUsername: ctx.telegram.username ?? null,
      })
      .onConflictDoUpdate({
        target: customers.telegramUserId,
        set: { name: input.name, phone: input.phone, telegramUsername: ctx.telegram.username ?? null },
      })
      .returning({ id: customers.id });
    return row.id;
  }
  const found = await tx.query.customers.findFirst({
    where: and(eq(customers.phone, input.phone), isNull(customers.telegramUserId)),
    columns: { id: true },
  });
  if (found) {
    await tx.update(customers).set({ name: input.name }).where(eq(customers.id, found.id));
    return found.id;
  }
  const [row] = await tx
    .insert(customers)
    .values({ name: input.name, phone: input.phone })
    .returning({ id: customers.id });
  return row.id;
}

export interface StatusActor {
  userId?: string;
  source: "admin" | "telegram-staff" | "system";
}

/**
 * Moves an order to a new status (row-locked, so two staff pressing at once can't double-advance).
 * Cancelling returns the stock. The customer is notified after the response.
 */
export async function changeOrderStatus(orderId: string, to: OrderStatus, actor: StatusActor) {
  const result = await db.transaction(async (tx) => {
    const [order] = await tx
      .select({ id: orders.id, status: orders.status, fulfillment: orders.fulfillment })
      .from(orders)
      .where(eq(orders.id, orderId))
      .for("update");
    if (!order) throw new OrderError("Order not found", "not_found");
    if (order.status === to) return { changed: false as const, from: order.status };
    if (!canTransition(order.status, to, order.fulfillment)) {
      throw new OrderError(`Can't move an order from ${order.status} to ${to}`, "invalid_transition");
    }

    await tx.update(orders).set({ status: to }).where(eq(orders.id, orderId));
    await tx.insert(orderEvents).values({
      orderId,
      fromStatus: order.status,
      toStatus: to,
      actorUserId: actor.userId ?? null,
      source: actor.source,
    });

    if (to === "cancelled") {
      const items = await tx
        .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId));
      for (const item of items) {
        await tx
          .update(productVariants)
          .set({ stock: sql`${productVariants.stock} + ${item.quantity}` })
          .where(eq(productVariants.id, item.variantId));
      }
    }
    return { changed: true as const, from: order.status };
  });

  if (result.changed) {
    if (to === "cancelled") revalidateWeb(TAGS.catalog); // stock was returned
    runInBackground("status notifications", async () => {
      await Promise.allSettled([notifyCustomerStatus(orderId), refreshStaffOrderMessage(orderId)]);
    });
  }
  return result;
}

/** Full order with customer and items, for the admin and notifications. */
export async function getOrderDetail(orderId: string) {
  return db.query.orders.findFirst({
    where: eq(orders.id, orderId),
    with: { customer: true, items: true },
  });
}

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

/** Customer-facing status page: no phone or address exposed. */
export async function getPublicOrder(code: string) {
  const order = await db.query.orders.findFirst({
    where: eq(orders.code, code),
    columns: {
      code: true,
      status: true,
      fulfillment: true,
      subtotalCents: true,
      deliveryFeeCents: true,
      totalCents: true,
      createdAt: true,
    },
    with: {
      items: { columns: { productName: true, sizeGrams: true, quantity: true, unitPriceCents: true } },
      events: { columns: { toStatus: true, createdAt: true }, orderBy: [desc(orderEvents.createdAt)] },
    },
  });
  return order ?? null;
}

/** Recent orders of a Telegram customer, for "My orders" in the Mini App. */
export async function listTelegramCustomerOrders(telegramUserId: number, limit = 10) {
  const customer = await db.query.customers.findFirst({
    where: eq(customers.telegramUserId, telegramUserId),
    columns: { id: true },
  });
  if (!customer) return [];
  const rows = await db.query.orders.findMany({
    where: eq(orders.customerId, customer.id),
    columns: { code: true, status: true, fulfillment: true, totalCents: true, createdAt: true },
    with: { items: { columns: { quantity: true } } },
    orderBy: [desc(orders.createdAt)],
    limit,
  });
  return rows.map(({ items, ...o }) => ({ ...o, itemCount: items.reduce((n, i) => n + i.quantity, 0) }));
}
