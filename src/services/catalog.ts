import { and, asc, eq } from "drizzle-orm";
import { db } from "../db";
import { products, productVariants } from "../db/schema";
import { readProductDetails, type ProductDetails } from "../lib/content/product-details";
import { mediaUrl } from "./storage";

export interface CatalogVariant {
  id: string;
  sizeGrams: number;
  priceCents: number;
  inStock: boolean;
}

export interface CatalogProduct {
  id: string;
  slug: string;
  name: string;
  roast: "light" | "medium" | "dark";
  region: string;
  process: string | null;
  altitude: string | null;
  variety: string | null;
  tagline: string;
  tastingNotes: string[];
  description: string;
  imageUrl: string | null;
  bagColor: string;
  /** Story, flavour profile, brew guide; gallery images are absolute URLs. */
  details: ProductDetails;
  variants: CatalogVariant[];
  fromPriceCents: number | null;
}

function toCatalogProduct(
  p: typeof products.$inferSelect & { variants: (typeof productVariants.$inferSelect)[] },
): CatalogProduct {
  const variants = p.variants
    .filter((v) => v.isActive)
    .sort((a, b) => a.sizeGrams - b.sizeGrams)
    .map((v) => ({ id: v.id, sizeGrams: v.sizeGrams, priceCents: v.priceCents, inStock: v.stock > 0 }));
  return {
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
    imageUrl: mediaUrl(p.imageKey),
    bagColor: p.bagColor,
    details: publicDetails(p.details),
    variants,
    fromPriceCents: variants.length ? Math.min(...variants.map((v) => v.priceCents)) : null,
  };
}

function publicDetails(raw: unknown): ProductDetails {
  const d = readProductDetails(raw);
  return {
    ...d,
    gallery: d.gallery.flatMap((g) => {
      const url = mediaUrl(g.image);
      return url ? [{ image: url, alt: g.alt }] : [];
    }),
  };
}

/** Active products for the public site. Stock is shown as in/out only — exact counts stay private. */
export async function getCatalog(): Promise<CatalogProduct[]> {
  const rows = await db.query.products.findMany({
    where: eq(products.isActive, true),
    orderBy: [asc(products.sortOrder), asc(products.name)],
    with: { variants: true },
  });
  return rows.map(toCatalogProduct);
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  const row = await db.query.products.findFirst({
    where: and(eq(products.slug, slug), eq(products.isActive, true)),
    with: { variants: true },
  });
  return row ? toCatalogProduct(row) : null;
}

export async function getActiveSlugs(): Promise<string[]> {
  const rows = await db.select({ slug: products.slug }).from(products).where(eq(products.isActive, true));
  return rows.map((r) => r.slug);
}
