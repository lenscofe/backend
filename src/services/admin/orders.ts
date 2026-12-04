import { and, count, desc, eq, gte, inArray, lt, notInArray, sql, sum } from "drizzle-orm";
import { db } from "../../db";
import {
  bulkRequests,
  customers,
  orderEvents,
  orderItems,
  orders,
  productVariants,
  products,
  user,
} from "../../db/schema";
import type { OrderStatus } from "../../lib/orders/status";

export type OrderFilter = "open" | OrderStatus | "all";

const OPEN: OrderStatus[] = ["new", "confirmed", "packing", "out_for_delivery", "ready_for_pickup"];

export async function listOrders(filter: OrderFilter, limit = 50) {
  const where =
    filter === "open"
      ? inArray(orders.status, OPEN)
      : filter === "all"
        ? undefined
        : eq(orders.status, filter);

  const rows = await db
    .select({
      id: orders.id,
      code: orders.code,
      status: orders.status,
      fulfillment: orders.fulfillment,
      channel: orders.channel,
      totalCents: orders.totalCents,
      createdAt: orders.createdAt,
      customerName: customers.name,
      customerPhone: customers.phone,
    })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(limit);

  if (rows.length === 0) return [];
  const items = await db
    .select({
      orderId: orderItems.orderId,
      productName: orderItems.productName,
      sizeGrams: orderItems.sizeGrams,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        rows.map((r) => r.id),
      ),
    );

  const byOrder = new Map<string, typeof items>();
  for (const it of items) byOrder.set(it.orderId, [...(byOrder.get(it.orderId) ?? []), it]);
  return rows.map((r) => ({ ...r, items: byOrder.get(r.id) ?? [] }));
}

export type OrderListItem = Awaited<ReturnType<typeof listOrders>>[number];

export async function orderCounts(): Promise<Record<OrderStatus, number>> {
  const rows = await db
    .select({ status: orders.status, n: count() })
    .from(orders)
    .where(notInArray(orders.status, ["completed", "cancelled"]))
    .groupBy(orders.status);
  const out = Object.fromEntries(OPEN.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** Today's figures in Addis Ababa time (UTC+3, no DST). */
export async function dashboardStats() {
  const now = new Date();
  const addis = new Date(now.getTime() + 3 * 3600_000);
  const startOfDay = new Date(
    Date.UTC(addis.getUTCFullYear(), addis.getUTCMonth(), addis.getUTCDate()) - 3 * 3600_000,
  );
  const endOfDay = new Date(startOfDay.getTime() + 24 * 3600_000);

  const [today] = await db
    .select({ n: count(), revenue: sum(orders.totalCents) })
    .from(orders)
    .where(
      and(
        gte(orders.createdAt, startOfDay),
        lt(orders.createdAt, endOfDay),
        sql`${orders.status} <> 'cancelled'`,
      ),
    );

  const [waiting] = await db.select({ n: count() }).from(orders).where(eq(orders.status, "new"));

  const lowStock = await db
    .select({ name: products.name, sizeGrams: productVariants.sizeGrams, stock: productVariants.stock })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      and(eq(productVariants.isActive, true), eq(products.isActive, true), lt(productVariants.stock, 10)),
    )
    .orderBy(productVariants.stock);

  const [bulkNew] = await db.select({ n: count() }).from(bulkRequests).where(eq(bulkRequests.status, "new"));

  return {
    ordersToday: today?.n ?? 0,
    revenueTodayCents: Number(today?.revenue ?? 0),
    waiting: waiting?.n ?? 0,
    lowStock,
    bulkNew: bulkNew?.n ?? 0,
  };
}

export async function listBulkRequests() {
  return db.select().from(bulkRequests).orderBy(desc(bulkRequests.createdAt)).limit(100);
}

export async function setBulkStatus(id: string, status: "new" | "quoted" | "won" | "lost") {
  await db.update(bulkRequests).set({ status }).where(eq(bulkRequests.id, id));
}

/** Status history of one order with the staff member who made each change. */
export async function getOrderHistory(orderId: string) {
  return db
    .select({
      toStatus: orderEvents.toStatus,
      source: orderEvents.source,
      createdAt: orderEvents.createdAt,
      actor: user.name,
    })
    .from(orderEvents)
    .leftJoin(user, eq(user.id, orderEvents.actorUserId))
    .where(eq(orderEvents.orderId, orderId))
    .orderBy(desc(orderEvents.createdAt));
}
