import { createRoute, z } from "@hono/zod-openapi";
import { readProductDetails } from "../../lib/content/product-details";
import { isUniqueViolation } from "../../lib/db-errors";
import { ApiError } from "../../lib/errors";
import type { StaffEnv } from "../../middleware/auth";
import { body, errors, json, router } from "../../openapi/route";
import { AdminProductSchema, IdParam, OkSchema } from "../../openapi/schemas";
import {
  getProductForAdmin,
  listProductsForAdmin,
  productInputSchema,
  saveProduct,
  setProductActive,
  type ProductInput,
} from "../../services/admin/catalog";
import { revalidateWeb, TAGS } from "../../services/revalidate";
import { mediaUrl } from "../../services/storage";

export const adminCatalogRoutes = router<StaffEnv>();
const tags = ["Admin · Products"];
const security = [{ StaffSession: [] }];

type ProductRow = NonNullable<Awaited<ReturnType<typeof getProductForAdmin>>>;
const toAdminProduct = (p: ProductRow) => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  roast: p.roast,
  region: p.region,
  process: p.process,
  altitude: p.altitude,
  variety: p.variety,
  tagline: p.tagline,
  tastingNotes: p.tastingNotes,
  description: p.description,
  bagColor: p.bagColor,
  details: readProductDetails(p.details),
  detailPreviews: Object.fromEntries(
    readProductDetails(p.details).gallery.flatMap((g) => {
      const url = mediaUrl(g.image);
      return url ? [[g.image, url]] : [];
    }),
  ),
  imageKey: p.imageKey,
  imageUrl: mediaUrl(p.imageKey),
  sortOrder: p.sortOrder,
  isActive: p.isActive,
  variants: p.variants.map((v) => ({
    id: v.id,
    sizeGrams: v.sizeGrams,
    priceCents: v.priceCents,
    stock: v.stock,
    isActive: v.isActive,
    sku: v.sku,
  })),
});

async function save(id: string | null, input: ProductInput) {
  try {
    const savedId = await saveProduct(id, input);
    revalidateWeb(TAGS.catalog);
    return (await getProductForAdmin(savedId))!;
  } catch (err) {
    if (isUniqueViolation(err, "products_slug_uq")) {
      throw new ApiError(409, "conflict", "Another coffee already uses this web address.", {
        slug: "Already in use",
      });
    }
    throw err;
  }
}

adminCatalogRoutes.openapi(
  createRoute({
    method: "get",
    path: "/products",
    tags,
    security,
    summary: "All products including inactive ones, with exact stock",
    responses: { 200: json(z.object({ products: z.array(AdminProductSchema) })), ...errors(401) },
  }),
  async (c) => c.json({ products: (await listProductsForAdmin()).map(toAdminProduct) }, 200),
);

adminCatalogRoutes.openapi(
  createRoute({
    method: "get",
    path: "/products/{id}",
    tags,
    security,
    summary: "One product",
    request: { params: IdParam },
    responses: { 200: json(AdminProductSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const p = await getProductForAdmin(c.req.valid("param").id);
    if (!p) throw new ApiError(404, "not_found", "Product not found");
    return c.json(toAdminProduct(p), 200);
  },
);

adminCatalogRoutes.openapi(
  createRoute({
    method: "post",
    path: "/products",
    tags,
    security,
    summary: "Create a product with its sizes",
    request: body(productInputSchema),
    responses: { 200: json(AdminProductSchema), ...errors(401, 409, 422) },
  }),
  async (c) => c.json(toAdminProduct(await save(null, c.req.valid("json"))), 200),
);

adminCatalogRoutes.openapi(
  createRoute({
    method: "put",
    path: "/products/{id}",
    tags,
    security,
    summary: "Update a product. Sizes left out are deactivated (order history keeps them).",
    request: { params: IdParam, ...body(productInputSchema) },
    responses: { 200: json(AdminProductSchema), ...errors(401, 404, 409, 422) },
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    if (!(await getProductForAdmin(id))) throw new ApiError(404, "not_found", "Product not found");
    return c.json(toAdminProduct(await save(id, c.req.valid("json"))), 200);
  },
);

adminCatalogRoutes.openapi(
  createRoute({
    method: "patch",
    path: "/products/{id}/active",
    tags,
    security,
    summary: "Show or hide a product on the website",
    request: { params: IdParam, ...body(z.object({ isActive: z.boolean() })) },
    responses: { 200: json(OkSchema), ...errors(401, 422) },
  }),
  async (c) => {
    await setProductActive(c.req.valid("param").id, c.req.valid("json").isActive);
    revalidateWeb(TAGS.catalog);
    return c.json({ ok: true as const }, 200);
  },
);
