import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../lib/errors";
import { bulkRequestSchema, checkoutSchema } from "../lib/validation";
import { limitByIp } from "../middleware/rate-limit";
import { body, errors, iso, json, router } from "../openapi/route";
import {
  CatalogProductSchema,
  CodeParam,
  LiveSectionSchema,
  OkSchema,
  PlacedOrderSchema,
  PublicOrderSchema,
  PublicPageSchema,
  ShopSettingsSchema,
  SlugParam,
} from "../openapi/schemas";
import { createBulkRequest } from "../services/bulk";
import { getCatalog, getProductBySlug } from "../services/catalog";
import { HOME_PAGE } from "../lib/content/pages";
import { getLiveSections, getPublicPage, listPublicPages, readShopSettings } from "../services/content";
import { getPublicOrder, placeOrder } from "../services/orders";
import { toApiError } from "./order-errors";

/**
 * Public endpoints used by the website (server-side reads, browser-side writes) and the Mini App.
 * Reads are cheap and cached by the website; writes are rate limited per IP.
 */
export const publicRoutes = router();

const tags = ["Public"];

publicRoutes.openapi(
  createRoute({
    method: "get",
    path: "/catalog",
    tags,
    summary: "Active coffees with their sizes",
    responses: { 200: json(z.object({ products: z.array(CatalogProductSchema) })) },
  }),
  async (c) => c.json({ products: await getCatalog() }, 200),
);

publicRoutes.openapi(
  createRoute({
    method: "get",
    path: "/products/{slug}",
    tags,
    summary: "One active coffee",
    request: { params: SlugParam },
    responses: { 200: json(CatalogProductSchema), ...errors(404) },
  }),
  async (c) => {
    const product = await getProductBySlug(c.req.valid("param").slug);
    if (!product) throw new ApiError(404, "not_found", "We couldn't find that coffee.");
    return c.json(product, 200);
  },
);

publicRoutes.openapi(
  createRoute({
    method: "get",
    path: "/pages",
    tags,
    summary: "Published custom pages (for the menu, footer and sitemap)",
    responses: { 200: json(z.object({ pages: z.array(PublicPageSchema) })) },
  }),
  async (c) => c.json({ pages: await listPublicPages() }, 200),
);

publicRoutes.openapi(
  createRoute({
    method: "get",
    path: "/pages/{page}",
    tags,
    summary: 'Published sections of "home" or a custom page (image fields are absolute URLs)',
    request: {
      params: z.object({
        page: z
          .string()
          .max(40)
          .openapi({ param: { name: "page", in: "path" } }),
      }),
    },
    responses: {
      200: json(
        z.object({
          /** Null for the homepage. */
          page: z.union([PublicPageSchema, z.null()]),
          sections: z.array(LiveSectionSchema),
        }),
      ),
      ...errors(404),
    },
  }),
  async (c) => {
    const key = c.req.valid("param").page.toLowerCase();
    const page = key === HOME_PAGE ? null : await getPublicPage(key);
    if (key !== HOME_PAGE && !page) throw new ApiError(404, "not_found", "We couldn't find that page.");
    const sections = await getLiveSections(key);
    return c.json({ page, sections } as never, 200);
  },
);

publicRoutes.openapi(
  createRoute({
    method: "get",
    path: "/settings",
    tags,
    summary: "Shop details: address, hours, delivery fee, announcement",
    responses: { 200: json(ShopSettingsSchema) },
  }),
  async (c) => c.json(await readShopSettings(), 200),
);

publicRoutes.use("/orders", limitByIp("checkout", 10, 10 * 60_000));
publicRoutes.openapi(
  createRoute({
    method: "post",
    path: "/orders",
    tags,
    summary: "Place a website order (idempotent on idempotencyKey)",
    request: body(checkoutSchema),
    responses: { 200: json(PlacedOrderSchema), ...errors(409, 422, 429) },
  }),
  async (c) => {
    try {
      const order = await placeOrder(c.req.valid("json"), { channel: "website" });
      return c.json({ code: order.code, totalCents: order.totalCents, duplicate: order.duplicate }, 200);
    } catch (err) {
      throw toApiError(err);
    }
  },
);

publicRoutes.openapi(
  createRoute({
    method: "get",
    path: "/orders/{code}",
    tags,
    summary: "Order status for the customer (no phone or address)",
    request: { params: CodeParam },
    responses: { 200: json(PublicOrderSchema), ...errors(404) },
  }),
  async (c) => {
    const order = await getPublicOrder(c.req.valid("param").code.toUpperCase());
    if (!order) throw new ApiError(404, "not_found", "We couldn't find that order.");
    return c.json(
      {
        ...order,
        createdAt: iso(order.createdAt),
        events: order.events.map((e) => ({ toStatus: e.toStatus, createdAt: iso(e.createdAt) })),
      },
      200,
    );
  },
);

publicRoutes.use("/bulk-requests", limitByIp("bulk", 5, 10 * 60_000));
publicRoutes.openapi(
  createRoute({
    method: "post",
    path: "/bulk-requests",
    tags,
    summary: "Café / office bulk enquiry",
    request: body(bulkRequestSchema),
    responses: { 200: json(OkSchema), ...errors(422, 429) },
  }),
  async (c) => {
    const input = c.req.valid("json");
    // Honeypot filled: accept silently so bots get no signal, but store nothing.
    if (!input.website) await createBulkRequest(input);
    return c.json({ ok: true as const }, 200);
  },
);
