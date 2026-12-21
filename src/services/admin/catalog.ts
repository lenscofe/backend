import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { products, productVariants } from "../../db/schema";
import { bagTextSchema, productDetailsSchema, readProductDetails } from "../../lib/content/product-details";

export async function listProductsForAdmin() {
  return db.query.products.findMany({
    orderBy: [asc(products.sortOrder), asc(products.name)],
    with: { variants: { orderBy: [asc(productVariants.sizeGrams)] } },
  });
}

export async function getProductForAdmin(id: string) {
  return db.query.products.findFirst({
    where: eq(products.id, id),
    with: { variants: { orderBy: [asc(productVariants.sizeGrams)] } },
  });
}

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes only")
  .max(60);

/** Optional text where an empty string means "none". */
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const productInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug,
  roast: z.enum(["light", "medium", "dark"]),
  region: z.string().trim().min(2).max(80),
  process: nullableText(40),
  altitude: nullableText(40),
  variety: nullableText(60),
  tagline: z.string().trim().max(80).default(""),
  tastingNotes: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  description: z.string().trim().max(2000).default(""),
  /** Omitted = keep the saved details (older admin versions don't send them). */
  details: productDetailsSchema.extend({ bag: bagTextSchema.optional() }).optional(),
  bagColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #2A1A12"),
  imageKey: nullableText(500),
  sortOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
  variants: z
    .array(
      z.object({
        id: z.uuid().optional(),
        sizeGrams: z.number().int().min(50).max(50_000),
        priceCents: z.number().int().min(1),
        stock: z.number().int().min(0).max(1_000_000),
        isActive: z.boolean().default(true),
      }),
    )
    .min(1, "Add at least one size")
    .max(6)
    .refine((vs) => new Set(vs.map((v) => v.sizeGrams)).size === vs.length, "Each size can only appear once"),
});

export type ProductInput = z.infer<typeof productInputSchema>;

/** Creates or updates a product and its sizes in one transaction. */
export async function saveProduct(id: string | null, input: ProductInput): Promise<string> {
  return db.transaction(async (tx) => {
    const { variants, details, ...rest } = input;
    let productId = id;
    // An admin from before the bag's words existed doesn't send them: the saved ones stay.
    const saved =
      details && !details.bag && productId
        ? await tx
            .select({ details: products.details })
            .from(products)
            .where(eq(products.id, productId))
            .for("update")
        : [];
    const fields = {
      ...rest,
      ...(details && {
        details: { ...details, bag: details.bag ?? readProductDetails(saved[0]?.details).bag },
      }),
    };
    if (productId) {
      await tx.update(products).set(fields).where(eq(products.id, productId));
    } else {
      const [row] = await tx.insert(products).values(fields).returning({ id: products.id });
      productId = row.id;
    }

    const existing = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.productId, productId));
    const keep = new Set(variants.filter((v) => v.id).map((v) => v.id));

    // Sizes removed in the form are deactivated, not deleted: past orders still reference them.
    for (const v of existing) {
      if (!keep.has(v.id)) {
        await tx.update(productVariants).set({ isActive: false }).where(eq(productVariants.id, v.id));
      }
    }
    for (const v of variants) {
      const sku = `${fields.slug}-${v.sizeGrams}`.toUpperCase();
      if (v.id) {
        await tx
          .update(productVariants)
          .set({
            sizeGrams: v.sizeGrams,
            priceCents: v.priceCents,
            stock: v.stock,
            isActive: v.isActive,
            sku,
          })
          .where(eq(productVariants.id, v.id));
      } else {
        await tx
          .insert(productVariants)
          .values({
            productId,
            sizeGrams: v.sizeGrams,
            priceCents: v.priceCents,
            stock: v.stock,
            isActive: v.isActive,
            sku,
          })
          .onConflictDoUpdate({
            target: [productVariants.productId, productVariants.sizeGrams],
            set: { priceCents: v.priceCents, stock: v.stock, isActive: v.isActive, sku },
          });
      }
    }
    return productId;
  });
}

export async function setProductActive(id: string, isActive: boolean) {
  await db.update(products).set({ isActive }).where(eq(products.id, id));
}
