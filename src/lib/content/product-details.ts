import { z } from "zod";

/**
 * The rich, optional story of one coffee, edited in the admin and shown on its page.
 * Stored as jsonb on `products.details`; every field has a default, so old rows parse cleanly.
 */

const text = (max: number) => z.string().trim().max(max);
/** 0 = not set (hidden on the site), 1–5 = low to high. */
const scale = z.number().int().min(0).max(5).default(0);

export const productDetailsSchema = z.object({
  /** Headline of the origin section, e.g. "Grown at the edge of the clouds." */
  storyTitle: text(100).default(""),
  /** Farm, washing station or cooperative. */
  producer: text(100).default(""),
  /** e.g. "2025/26" or "Dec 2025". */
  harvest: text(40).default(""),
  acidity: scale,
  body: scale,
  sweetness: scale,
  /** e.g. "Pour-over", "Espresso", "Jebena". */
  brewMethods: z.array(text(30).min(1, "Required")).max(6).default([]),
  /** Brew recipe cards. Empty = the website shows its standard pour-over recipe. */
  brewGuide: z
    .array(z.object({ value: text(20).min(1, "Required"), label: text(80).min(1, "Required") }))
    .max(6)
    .default([]),
  /** Extra photos (storage keys in the database, absolute URLs in public responses). */
  gallery: z
    .array(
      z.object({ image: z.string().trim().min(1, "Upload a photo").max(500), alt: text(120).default("") }),
    )
    .max(6)
    .default([]),
});

export type ProductDetails = z.infer<typeof productDetailsSchema>;

export const emptyProductDetails: ProductDetails = productDetailsSchema.parse({});

/** Reads stored details, falling back to empty ones if a row holds something unexpected. */
export function readProductDetails(raw: unknown): ProductDetails {
  const parsed = productDetailsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : emptyProductDetails;
}
