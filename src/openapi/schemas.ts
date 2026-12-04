import { z } from "@hono/zod-openapi";
import { pageMetaSchema } from "../lib/content/pages";
import { productDetailsSchema } from "../lib/content/product-details";
import { SECTION_TYPES, sectionSchemas, type SectionType } from "../lib/content/sections";
import { shopSettingsSchema } from "../lib/content/settings";
import { ORDER_STATUSES } from "../lib/orders/status";

/**
 * Response and parameter schemas for the OpenAPI document. Frontends generate their types
 * from /openapi.json (`npm run api:types` in each frontend repo), so these are the contract.
 */

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: "validation_failed" }),
      message: z.string().openapi({ example: "Please check the highlighted fields." }),
      fields: z.record(z.string(), z.string()).optional(),
    }),
  })
  .openapi("Error");

export const OkSchema = z.object({ ok: z.literal(true) }).openapi("Ok");

export const IdParam = z.object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) });
export const SlugParam = z.object({
  slug: z
    .string()
    .max(80)
    .openapi({ param: { name: "slug", in: "path" } }),
});
export const CodeParam = z.object({
  code: z
    .string()
    .max(20)
    .openapi({ param: { name: "code", in: "path" }, example: "LN-7K2QD" }),
});

export const RoastSchema = z.enum(["light", "medium", "dark"]).openapi("Roast");
export const OrderStatusSchema = z.enum(ORDER_STATUSES).openapi("OrderStatus");
export const FulfillmentSchema = z.enum(["delivery", "pickup"]).openapi("Fulfillment");
export const ChannelSchema = z.enum(["website", "telegram"]).openapi("Channel");
export const SectionTypeSchema = z
  .enum(SECTION_TYPES as [SectionType, ...SectionType[]])
  .openapi("SectionType");

/* ── Catalogue ─────────────────────────────────────────── */

/** In public responses gallery images are absolute URLs; in admin responses they are storage keys. */
export const ProductDetailsSchema = productDetailsSchema.openapi("ProductDetails");

export const CatalogVariantSchema = z
  .object({ id: z.uuid(), sizeGrams: z.int(), priceCents: z.int(), inStock: z.boolean() })
  .openapi("CatalogVariant");

export const CatalogProductSchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    roast: RoastSchema,
    region: z.string(),
    process: z.string().nullable(),
    altitude: z.string().nullable(),
    variety: z.string().nullable(),
    tagline: z.string(),
    tastingNotes: z.array(z.string()),
    description: z.string(),
    imageUrl: z.string().nullable(),
    bagColor: z.string(),
    details: ProductDetailsSchema,
    variants: z.array(CatalogVariantSchema),
    fromPriceCents: z.int().nullable(),
  })
  .openapi("CatalogProduct");

/* ── Content ───────────────────────────────────────────── */

/** One schema per section type, tagged by `type`, so clients get exact content types. */
const sectionVariants = SECTION_TYPES.map((type) =>
  z.object({ id: z.uuid(), type: z.literal(type), content: sectionSchemas[type] }),
);
export const LiveSectionSchema = z
  .discriminatedUnion(
    "type",
    sectionVariants as unknown as [(typeof sectionVariants)[0], ...typeof sectionVariants],
  )
  .openapi("LiveSection");

export const ShopSettingsSchema = shopSettingsSchema.openapi("ShopSettings");

export const PublicPageSchema = z
  .object({
    slug: z.string(),
    title: z.string(),
    description: z.string(),
    showInNav: z.boolean(),
    navLabel: z.string(),
  })
  .openapi("PublicPage");

export const AdminPageSchema = pageMetaSchema
  .extend({
    slug: z.string(),
    publishedAt: z.iso.datetime().nullable(),
    sectionCount: z.int(),
    pendingChanges: z.int(),
  })
  .openapi("AdminPage");

export const PageQuery = z.object({
  page: z
    .string()
    .max(40)
    .default("home")
    .openapi({ param: { name: "page", in: "query" }, description: '"home" or a custom page slug' }),
});

export const PageSlugParam = z.object({
  slug: z
    .string()
    .max(40)
    .openapi({ param: { name: "slug", in: "path" } }),
});

/* ── Orders ────────────────────────────────────────────── */

export const PlacedOrderSchema = z
  .object({ code: z.string(), totalCents: z.int(), duplicate: z.boolean() })
  .openapi("PlacedOrder");

export const PublicOrderSchema = z
  .object({
    code: z.string(),
    status: OrderStatusSchema,
    fulfillment: FulfillmentSchema,
    subtotalCents: z.int(),
    deliveryFeeCents: z.int(),
    totalCents: z.int(),
    createdAt: z.iso.datetime(),
    items: z.array(
      z.object({ productName: z.string(), sizeGrams: z.int(), quantity: z.int(), unitPriceCents: z.int() }),
    ),
    events: z.array(z.object({ toStatus: OrderStatusSchema, createdAt: z.iso.datetime() })),
  })
  .openapi("PublicOrder");

export const CustomerOrderSummarySchema = z
  .object({
    code: z.string(),
    status: OrderStatusSchema,
    fulfillment: FulfillmentSchema,
    totalCents: z.int(),
    createdAt: z.iso.datetime(),
    itemCount: z.int(),
  })
  .openapi("CustomerOrderSummary");

/* ── Admin ─────────────────────────────────────────────── */

export const StaffUserSchema = z
  .object({ id: z.string(), name: z.string(), email: z.string(), role: z.enum(["owner", "staff"]) })
  .openapi("StaffUser");

export const AdminOrderListItemSchema = z
  .object({
    id: z.uuid(),
    code: z.string(),
    status: OrderStatusSchema,
    fulfillment: FulfillmentSchema,
    channel: ChannelSchema,
    totalCents: z.int(),
    createdAt: z.iso.datetime(),
    customerName: z.string(),
    customerPhone: z.string(),
    items: z.array(z.object({ productName: z.string(), sizeGrams: z.int(), quantity: z.int() })),
  })
  .openapi("AdminOrderListItem");

export const AdminOrderDetailSchema = z
  .object({
    id: z.uuid(),
    code: z.string(),
    status: OrderStatusSchema,
    fulfillment: FulfillmentSchema,
    channel: ChannelSchema,
    deliveryAddress: z.string().nullable(),
    notes: z.string().nullable(),
    subtotalCents: z.int(),
    deliveryFeeCents: z.int(),
    totalCents: z.int(),
    createdAt: z.iso.datetime(),
    customer: z.object({
      name: z.string(),
      phone: z.string(),
      telegramUsername: z.string().nullable(),
    }),
    items: z.array(
      z.object({
        id: z.uuid(),
        productName: z.string(),
        sizeGrams: z.int(),
        quantity: z.int(),
        unitPriceCents: z.int(),
      }),
    ),
    history: z.array(
      z.object({
        toStatus: OrderStatusSchema,
        source: z.string(),
        createdAt: z.iso.datetime(),
        actor: z.string().nullable(),
      }),
    ),
    /** The statuses staff may move this order to right now (next step and/or cancel). */
    allowedNext: z.array(OrderStatusSchema),
  })
  .openapi("AdminOrderDetail");

export const DashboardSchema = z
  .object({
    ordersToday: z.int(),
    revenueTodayCents: z.int(),
    waiting: z.int(),
    bulkNew: z.int(),
    lowStock: z.array(z.object({ name: z.string(), sizeGrams: z.int(), stock: z.int() })),
    openCounts: z.record(OrderStatusSchema, z.int()),
  })
  .openapi("Dashboard");

export const AdminVariantSchema = z
  .object({
    id: z.uuid(),
    sizeGrams: z.int(),
    priceCents: z.int(),
    stock: z.int(),
    isActive: z.boolean(),
    sku: z.string(),
  })
  .openapi("AdminVariant");

export const AdminProductSchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    roast: RoastSchema,
    region: z.string(),
    process: z.string().nullable(),
    altitude: z.string().nullable(),
    variety: z.string().nullable(),
    tagline: z.string(),
    tastingNotes: z.array(z.string()),
    description: z.string(),
    bagColor: z.string(),
    details: ProductDetailsSchema,
    /** Storage key → public URL for the gallery images in `details`. */
    detailPreviews: z.record(z.string(), z.string()),
    imageKey: z.string().nullable(),
    imageUrl: z.string().nullable(),
    sortOrder: z.int(),
    isActive: z.boolean(),
    variants: z.array(AdminVariantSchema),
  })
  .openapi("AdminProduct");

export const DraftSectionSchema = z
  .object({
    id: z.uuid(),
    type: SectionTypeSchema,
    content: z.record(z.string(), z.unknown()),
    visible: z.boolean(),
    position: z.int(),
    isLive: z.boolean(),
    changed: z.boolean(),
    summary: z.string(),
  })
  .openapi("DraftSection");

export const SectionDetailSchema = z
  .object({
    id: z.uuid(),
    type: SectionTypeSchema,
    content: z.record(z.string(), z.unknown()),
    visible: z.boolean(),
    isLive: z.boolean(),
    /** Storage key → public URL, for image previews in the editor. */
    previews: z.record(z.string(), z.string()),
  })
  .openapi("SectionDetail");

export const SectionTypeInfoSchema = z
  .object({ type: SectionTypeSchema, label: z.string(), description: z.string() })
  .openapi("SectionTypeInfo");

export const BulkStatusSchema = z.enum(["new", "quoted", "won", "lost"]).openapi("BulkStatus");

export const BulkRequestSchema = z
  .object({
    id: z.uuid(),
    businessName: z.string(),
    contactName: z.string().nullable(),
    phone: z.string(),
    coffeePreference: z.string().nullable(),
    quantityKg: z.number(),
    notes: z.string().nullable(),
    status: BulkStatusSchema,
    createdAt: z.iso.datetime(),
  })
  .openapi("BulkRequest");

export const UploadTicketSchema = z
  .object({
    url: z.string(),
    fields: z.record(z.string(), z.string()),
    key: z.string(),
    publicUrl: z.string(),
  })
  .openapi("UploadTicket");
