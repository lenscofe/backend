import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../lib/errors";
import { canTransition, ORDER_STATUSES } from "../../lib/orders/status";
import type { StaffEnv } from "../../middleware/auth";
import { body, errors, iso, json, router } from "../../openapi/route";
import {
  AdminOrderDetailSchema,
  AdminOrderListItemSchema,
  BulkRequestSchema,
  BulkStatusSchema,
  DashboardSchema,
  IdParam,
  OkSchema,
  OrderStatusSchema,
} from "../../openapi/schemas";
import {
  dashboardStats,
  getOrderHistory,
  listBulkRequests,
  listOrders,
  orderCounts,
  setBulkStatus,
} from "../../services/admin/orders";
import { changeOrderStatus, getOrderDetail } from "../../services/orders";
import { toApiError } from "../order-errors";

export const adminOrderRoutes = router<StaffEnv>();
const tags = ["Admin · Orders"];
const security = [{ StaffSession: [] }];

adminOrderRoutes.openapi(
  createRoute({
    method: "get",
    path: "/dashboard",
    tags,
    security,
    summary: "Today's figures, open order counts and low stock",
    responses: { 200: json(DashboardSchema), ...errors(401) },
  }),
  async (c) => {
    const [stats, openCounts] = await Promise.all([dashboardStats(), orderCounts()]);
    return c.json({ ...stats, openCounts }, 200);
  },
);

adminOrderRoutes.openapi(
  createRoute({
    method: "get",
    path: "/orders",
    tags,
    security,
    summary: "Orders, newest first",
    request: {
      query: z.object({
        status: z.enum(["open", "all", ...ORDER_STATUSES]).default("open"),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
    },
    responses: { 200: json(z.object({ orders: z.array(AdminOrderListItemSchema) })), ...errors(401, 422) },
  }),
  async (c) => {
    const { status, limit } = c.req.valid("query");
    const orders = await listOrders(status, limit);
    return c.json({ orders: orders.map((o) => ({ ...o, createdAt: iso(o.createdAt) })) }, 200);
  },
);

adminOrderRoutes.openapi(
  createRoute({
    method: "get",
    path: "/orders/{id}",
    tags,
    security,
    summary: "One order with customer, items and status history",
    request: { params: IdParam },
    responses: { 200: json(AdminOrderDetailSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const order = await getOrderDetail(id);
    if (!order) throw new ApiError(404, "not_found", "Order not found");
    const history = await getOrderHistory(id);
    return c.json(
      {
        id: order.id,
        code: order.code,
        status: order.status,
        fulfillment: order.fulfillment,
        channel: order.channel,
        deliveryAddress: order.deliveryAddress,
        notes: order.notes,
        subtotalCents: order.subtotalCents,
        deliveryFeeCents: order.deliveryFeeCents,
        totalCents: order.totalCents,
        createdAt: iso(order.createdAt),
        customer: {
          name: order.customer.name,
          phone: order.customer.phone,
          telegramUsername: order.customer.telegramUsername,
        },
        items: order.items.map((i) => ({
          id: i.id,
          productName: i.productName,
          sizeGrams: i.sizeGrams,
          quantity: i.quantity,
          unitPriceCents: i.unitPriceCents,
        })),
        history: history.map((h) => ({ ...h, createdAt: iso(h.createdAt) })),
        allowedNext: ORDER_STATUSES.filter((s) => canTransition(order.status, s, order.fulfillment)),
      },
      200,
    );
  },
);

adminOrderRoutes.openapi(
  createRoute({
    method: "post",
    path: "/orders/{id}/status",
    tags,
    security,
    summary: "Move an order to its next status, or cancel it (returns stock)",
    request: { params: IdParam, ...body(z.object({ status: OrderStatusSchema })) },
    responses: { 200: json(z.object({ changed: z.boolean() })), ...errors(401, 404, 409, 422) },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const { status } = c.req.valid("json");
    try {
      const result = await changeOrderStatus(id, status, { userId: c.var.staff.user.id, source: "admin" });
      return c.json({ changed: result.changed }, 200);
    } catch (err) {
      throw toApiError(err);
    }
  },
);

adminOrderRoutes.openapi(
  createRoute({
    method: "get",
    path: "/bulk-requests",
    tags,
    security,
    summary: "Bulk enquiries, newest first",
    responses: { 200: json(z.object({ requests: z.array(BulkRequestSchema) })), ...errors(401) },
  }),
  async (c) => {
    const rows = await listBulkRequests();
    return c.json(
      {
        requests: rows.map((r) => ({
          id: r.id,
          businessName: r.businessName,
          contactName: r.contactName,
          phone: r.phone,
          coffeePreference: r.coffeePreference,
          quantityKg: r.quantityKg,
          notes: r.notes,
          status: r.status,
          createdAt: iso(r.createdAt),
        })),
      },
      200,
    );
  },
);

adminOrderRoutes.openapi(
  createRoute({
    method: "patch",
    path: "/bulk-requests/{id}",
    tags,
    security,
    summary: "Update a bulk enquiry's status",
    request: { params: IdParam, ...body(z.object({ status: BulkStatusSchema })) },
    responses: { 200: json(OkSchema), ...errors(401, 422) },
  }),
  async (c) => {
    await setBulkStatus(c.req.valid("param").id, c.req.valid("json").status);
    return c.json({ ok: true as const }, 200);
  },
);
