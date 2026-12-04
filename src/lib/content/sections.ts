import { z } from "zod";

/**
 * Every homepage section type, its editable fields and its defaults.
 * The admin editor, the database (jsonb) and the public renderer all share these schemas,
 * so a section can never be saved in a shape the site can't render.
 */

const text = (max: number) => z.string().trim().max(max);
const optionalImage = z.string().trim().max(500).nullable().default(null);
const link = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || v.startsWith("/") || v.startsWith("#") || /^https?:\/\//.test(v), {
    message: "Link must start with /, # or https://",
  });

export const sectionSchemas = {
  hero: z.object({
    eyebrow: text(60).default("New harvest"),
    title: text(80).min(1).default("Yirgacheffe."),
    subtitle: text(160).default("Bright. Floral. Ridiculously fresh."),
    primaryLabel: text(30).default("Buy"),
    primaryHref: link.default("/beans/yirgacheffe"),
    secondaryLabel: text(30).default("Learn more"),
    secondaryHref: link.default("#beans"),
    image: optionalImage,
  }),
  product_tiles: z.object({
    title: text(80).default("Choose your origin."),
    /** Product slugs to show, in order. Empty = all active products. */
    productSlugs: z.array(z.string().max(80)).max(12).default([]),
  }),
  roast_compare: z.object({
    title: text(80).min(1).default("Which roast is right for you?"),
  }),
  banner: z.object({
    eyebrow: text(60).default(""),
    title: text(100).min(1).default("Something new is brewing."),
    text: text(240).default(""),
    buttonLabel: text(30).default(""),
    buttonHref: link.default(""),
    tone: z.enum(["dark", "light", "accent", "gold"]).default("dark"),
    image: optionalImage,
  }),
  text_image: z.object({
    eyebrow: text(60).default(""),
    title: text(100).min(1).default("Our story."),
    body: text(1500).default(""),
    image: optionalImage,
    imageSide: z.enum(["left", "right"]).default("left"),
  }),
  gallery: z.object({
    title: text(80).default(""),
    images: z
      .array(z.object({ image: z.string().max(500), alt: text(120).default("") }))
      .max(9)
      .default([]),
  }),
  business: z.object({
    eyebrow: text(60).default("LENS for Business"),
    title: text(80).min(1).default("Your café. Our beans."),
    text: text(240).default("Bulk orders from 5kg for cafés, offices and resellers."),
  }),
  telegram: z.object({
    eyebrow: text(60).default("LENS on Telegram"),
    title: text(80).min(1).default("Order in two taps."),
    text: text(200).default("Delivery or pickup. Live order updates in chat."),
    buttonLabel: text(30).default("Open the Mini App"),
    image: optionalImage,
  }),
  faq: z.object({
    title: text(80).default("Questions."),
    items: z
      .array(z.object({ q: text(200).min(1), a: text(1000).min(1) }))
      .max(20)
      .default([]),
  }),
  visit: z.object({
    title: text(80).min(1).default("Come smell the roastery."),
  }),
  features: z.object({
    eyebrow: text(60).default(""),
    title: text(100).default("Why LENS."),
    items: z
      .array(z.object({ title: text(60).min(1, "Required"), text: text(240).default("") }))
      .max(6)
      .default([
        { title: "Roasted every week", text: "Small batches in Addis Ababa, so your beans arrive fresh." },
        {
          title: "Straight from Ethiopia",
          text: "Single-origin coffees from the regions that made coffee famous.",
        },
        { title: "Delivered to your door", text: "Order on the website or in Telegram. Delivery or pickup." },
      ]),
  }),
  testimonials: z.object({
    title: text(80).default("What people say."),
    items: z
      .array(
        z.object({
          quote: text(400).min(1, "Required"),
          name: text(60).min(1, "Required"),
          role: text(60).default(""),
        }),
      )
      .max(9)
      .default([]),
  }),
  stats: z.object({
    title: text(80).default(""),
    items: z
      .array(z.object({ value: text(20).min(1, "Required"), label: text(60).min(1, "Required") }))
      .max(4)
      .default([]),
  }),
} as const;

export type SectionType = keyof typeof sectionSchemas;
export const SECTION_TYPES = Object.keys(sectionSchemas) as SectionType[];

export type SectionContentMap = { [K in SectionType]: z.infer<(typeof sectionSchemas)[K]> };
export type SectionContent = SectionContentMap[SectionType];

export const SECTION_META: Record<SectionType, { label: string; description: string }> = {
  hero: { label: "Hero", description: "Big headline, image and buttons" },
  product_tiles: { label: "Product tiles", description: "Grid of coffees" },
  roast_compare: { label: "Roast compare", description: "Light, medium, dark explainer" },
  banner: { label: "Banner", description: "Promotion or announcement" },
  text_image: { label: "Text + image", description: "Story or feature" },
  gallery: { label: "Gallery", description: "Up to 9 photos" },
  business: { label: "Business", description: "Bulk-order request form" },
  telegram: { label: "Telegram", description: "Promote the Mini App" },
  faq: { label: "FAQ", description: "Questions and answers" },
  visit: { label: "Visit", description: "Address, hours and contact" },
  features: { label: "Features", description: "Three to six short selling points" },
  testimonials: { label: "Testimonials", description: "Customer quotes" },
  stats: { label: "Numbers", description: "Up to four big numbers, e.g. 2,300 m altitude" },
};

export function defaultSectionContent<T extends SectionType>(type: T): SectionContentMap[T] {
  return sectionSchemas[type].parse({}) as SectionContentMap[T];
}

export function parseSectionContent<T extends SectionType>(type: T, input: unknown): SectionContentMap[T] {
  return sectionSchemas[type].parse(input) as SectionContentMap[T];
}

/** Human-readable one-liner for lists in the admin. */
export function sectionSummary(type: SectionType, content: SectionContent): string {
  const c = content as Record<string, unknown>;
  const title = typeof c.title === "string" && c.title ? c.title : SECTION_META[type].label;
  return title;
}
