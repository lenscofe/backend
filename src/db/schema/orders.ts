import { relations, sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { productVariants } from "./catalog";

export const orderStatus = pgEnum("order_status", [
  "new",
  "confirmed",
  "packing",
  "out_for_delivery",
  "ready_for_pickup",
  "completed",
  "cancelled",
]);
export const fulfillmentMethod = pgEnum("fulfillment_method", ["delivery", "pickup"]);
export const paymentMethod = pgEnum("payment_method", ["cash", "chapa"]);
export const paymentStatus = pgEnum("payment_status", ["unpaid", "paid", "refunded"]);
export const orderChannel = pgEnum("order_channel", ["website", "telegram"]);
export const bulkRequestStatus = pgEnum("bulk_request_status", ["new", "quoted", "won", "lost"]);

export const customers = pgTable(
  "customers",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    phone: text().notNull(),
    telegramUserId: bigint({ mode: "number" }),
    telegramUsername: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("customers_telegram_user_id_uq").on(t.telegramUserId),
    index("customers_phone_idx").on(t.phone),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Short human-friendly reference shown to customers and staff, e.g. "LN-7K3Q9". */
    code: text().notNull(),
    /** Client-generated key so retries / double taps never create duplicate orders. */
    idempotencyKey: text().notNull(),
    customerId: uuid()
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    channel: orderChannel().notNull(),
    status: orderStatus().notNull().default("new"),
    fulfillment: fulfillmentMethod().notNull(),
    deliveryAddress: text(),
    notes: text(),
    paymentMethod: paymentMethod().notNull().default("cash"),
    paymentStatus: paymentStatus().notNull().default("unpaid"),
    subtotalCents: integer().notNull(),
    deliveryFeeCents: integer().notNull().default(0),
    totalCents: integer().notNull(),
    /** Telegram message in the staff group, so its buttons can be updated as status changes. */
    staffMessageId: bigint({ mode: "number" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("orders_code_uq").on(t.code),
    uniqueIndex("orders_idempotency_key_uq").on(t.idempotencyKey),
    index("orders_status_created_idx").on(t.status, t.createdAt),
    index("orders_customer_idx").on(t.customerId),
    check("orders_total_matches", sql`${t.totalCents} = ${t.subtotalCents} + ${t.deliveryFeeCents}`),
    check(
      "orders_delivery_address_required",
      sql`${t.fulfillment} <> 'delivery' OR ${t.deliveryAddress} IS NOT NULL`,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid()
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    // Snapshot of what was bought, so later catalog edits never rewrite order history.
    productName: text().notNull(),
    sizeGrams: integer().notNull(),
    unitPriceCents: integer().notNull(),
    quantity: integer().notNull(),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

/** Append-only audit trail of every status change: who, when, from where. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: orderStatus(),
    toStatus: orderStatus().notNull(),
    actorUserId: text().references(() => user.id, { onDelete: "set null" }),
    /** "admin", "telegram-staff", "system" */
    source: text().notNull(),
    meta: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

export const bulkRequests = pgTable(
  "bulk_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    businessName: text().notNull(),
    contactName: text(),
    phone: text().notNull(),
    coffeePreference: text(),
    quantityKg: numeric({ precision: 8, scale: 1, mode: "number" }).notNull(),
    notes: text(),
    status: bulkRequestStatus().notNull().default("new"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("bulk_requests_status_created_idx").on(t.status, t.createdAt)],
);

export const customersRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  items: many(orderItems),
  events: many(orderEvents),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  variant: one(productVariants, {
    fields: [orderItems.variantId],
    references: [productVariants.id],
  }),
}));

export const orderEventsRelations = relations(orderEvents, ({ one }) => ({
  order: one(orders, { fields: [orderEvents.orderId], references: [orders.id] }),
}));
