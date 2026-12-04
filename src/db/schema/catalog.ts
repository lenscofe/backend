import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ProductDetails } from "../../lib/content/product-details";

export const roastLevel = pgEnum("roast_level", ["light", "medium", "dark"]);

export const products = pgTable(
  "products",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull(),
    name: text().notNull(),
    roast: roastLevel().notNull(),
    region: text().notNull(),
    process: text(),
    altitude: text(),
    variety: text(),
    /** Short line shown on tiles, e.g. "Jasmine. Bergamot. Lemon." */
    tagline: text().notNull().default(""),
    tastingNotes: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    description: text().notNull().default(""),
    /** Story, flavour profile, brew guide and gallery. Shape: lib/content/product-details.ts. */
    details: jsonb()
      .$type<ProductDetails>()
      .notNull()
      .default({} as ProductDetails),
    /** Object-storage key of the main product image. */
    imageKey: text(),
    /** Brand colour of the bag, used as image placeholder and accent. */
    bagColor: text().notNull().default("#2A1A12"),
    isActive: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("products_slug_uq").on(t.slug),
    index("products_active_sort_idx").on(t.isActive, t.sortOrder),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sizeGrams: integer().notNull(),
    /** Price in santim (1 ETB = 100 santim). Integers only: never floats for money. */
    priceCents: integer().notNull(),
    stock: integer().notNull().default(0),
    sku: text().notNull(),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("product_variants_sku_uq").on(t.sku),
    uniqueIndex("product_variants_product_size_uq").on(t.productId, t.sizeGrams),
    check("product_variants_price_positive", sql`${t.priceCents} > 0`),
    check("product_variants_stock_non_negative", sql`${t.stock} >= 0`),
    check("product_variants_size_positive", sql`${t.sizeGrams} > 0`),
  ],
);

export const productsRelations = relations(products, ({ many }) => ({
  variants: many(productVariants),
}));

export const productVariantsRelations = relations(productVariants, ({ one }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
}));
