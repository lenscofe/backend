import { z } from "zod";

/**
 * Custom pages (e.g. /story) that staff build from the same sections as the homepage.
 * The homepage itself is the built-in page "home" and has no row in `site_pages`.
 */

export const HOME_PAGE = "home";

/** Paths the website already uses (or may use), so a custom page can never shadow them. */
export const RESERVED_PAGE_SLUGS = new Set([
  HOME_PAGE,
  "admin",
  "api",
  "app",
  "bag",
  "beans",
  "cart",
  "checkout",
  "icon",
  "login",
  "order",
  "orders",
  "preview",
  "robots",
  "sitemap",
  "static",
  "tg",
  "v1",
  "_next",
]);

export const pageSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Use at least 2 characters")
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes only")
  .refine((s) => !RESERVED_PAGE_SLUGS.has(s), "This address is used by the website. Pick another.");

/** A page key in section requests: "home" or a custom page slug. */
export const pageKeySchema = z.union([z.literal(HOME_PAGE), pageSlugSchema]);

export const pageMetaSchema = z.object({
  title: z.string().trim().min(1, "Give the page a title").max(80),
  /** Shown by search engines and link previews. */
  description: z.string().trim().max(200).default(""),
  /** Adds the page to the website menu and footer. */
  showInNav: z.boolean().default(false),
  /** Menu text; falls back to the title. */
  navLabel: z.string().trim().max(30).default(""),
  /** Hidden pages return 404 on the website, even when published. */
  visible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

export type PageMeta = z.infer<typeof pageMetaSchema>;

export const createPageSchema = z.object({
  slug: pageSlugSchema,
  title: pageMetaSchema.shape.title,
});
