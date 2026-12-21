import { z } from "zod";

/**
 * The rich, optional story of one coffee, edited in the admin and shown on its page.
 * Stored as jsonb on `products.details`; every field has a default, so old rows parse cleanly.
 */

const text = (max: number) => z.string().trim().max(max);
/** 0 = not set (hidden on the site), 1–5 = low to high. */
const scale = z.number().int().min(0).max(5).default(0);

/**
 * The words printed on the coffee's 3D bag. Empty = the bag's standard words (the website holds
 * them, built from the coffee's name, roast and so on); "-" = leave that line off the bag.
 */
const bagWord = (max: number) => text(max).default("");
export const bagTextSchema = z.object({
  /** Front: under the LENS logo ("Coffee"), also on the sides and back. */
  underLogo: bagWord(20),
  /** The coffee's name as printed, when it should differ from the shop's. */
  name: bagWord(40),
  /** Two small lines under the name ("100% Arabica coffee"; "Light roast · Ethiopian coffee"). */
  line1: bagWord(50),
  line2: bagWord(50),
  /** "Product of …" (front and back). */
  origin: bagWord(30),
  /** Back: beside its icons ("Highland grown", "100% Arabica", "Roasted in Addis"). */
  grown: bagWord(30),
  arabica: bagWord(30),
  roasted: bagWord(30),
  /** Back: over the brew methods, the storage line, and the roast date's box. */
  brewTitle: bagWord(30),
  storage: bagWord(80),
  roastedOn: bagWord(20),
});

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
  bag: bagTextSchema.prefault({}),
});

export type ProductDetails = z.infer<typeof productDetailsSchema>;

export const emptyProductDetails: ProductDetails = productDetailsSchema.parse({});

/** Reads stored details, falling back to empty ones if a row holds something unexpected. */
export function readProductDetails(raw: unknown): ProductDetails {
  const parsed = productDetailsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : emptyProductDetails;
}
