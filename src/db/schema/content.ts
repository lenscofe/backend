import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { SectionContent } from "../../lib/content/sections";
import type { ShopSettings } from "../../lib/content/settings";

export const sectionType = pgEnum("section_type", [
  "hero",
  "product_tiles",
  "roast_compare",
  "banner",
  "text_image",
  "gallery",
  "business",
  "telegram",
  "faq",
  "visit",
]);

/**
 * Homepage (and future pages) built from ordered sections that staff edit in the admin.
 *
 * Draft / publish model:
 *  - Staff edits only touch the `draft*` columns.
 *  - "Publish" copies draft → live in one transaction and deletes rows marked `draftDeleted`.
 *  - The public site reads only rows with `isLive = true`, so half-finished edits never leak.
 */
export const pageSections = pgTable(
  "page_sections",
  {
    id: uuid().primaryKey().defaultRandom(),
    page: text().notNull().default("home"),
    type: sectionType().notNull(),

    content: jsonb().$type<SectionContent>().notNull(),
    visible: boolean().notNull().default(true),
    position: integer().notNull(),
    isLive: boolean().notNull().default(false),

    draftContent: jsonb().$type<SectionContent>().notNull(),
    draftVisible: boolean().notNull().default(true),
    draftPosition: integer().notNull(),
    draftDeleted: boolean().notNull().default(false),

    publishedAt: timestamp({ withTimezone: true }),
    updatedBy: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("page_sections_live_idx").on(t.page, t.isLive, t.position),
    index("page_sections_draft_idx").on(t.page, t.draftPosition),
  ],
);

/** Single-row table (id = 1) for shop-wide settings: contact info, hours, delivery, announcement. */
export const shopSettings = pgTable("shop_settings", {
  id: integer().primaryKey().default(1),
  data: jsonb().$type<ShopSettings>().notNull(),
  updatedBy: text(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
