import { z } from "zod";

/**
 * Every homepage section type, its editable fields and its defaults.
 * The admin editor, the database (jsonb) and the public renderer all share these schemas,
 * so a section can never be saved in a shape the site can't render.
 */

const text = (max: number) => z.string().trim().max(max);
const optionalImage = z.string().trim().max(500).nullable().default(null);
export const link = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || v.startsWith("/") || v.startsWith("#") || /^https?:\/\//.test(v), {
    message: "Link must start with /, # or https://",
  });

/* ── Shared design controls ──────────────────────────────────────────
 * Every section carries a `design` object. Every field defaults to "auto", which renders the
 * section exactly as it looked before these controls existed, so saved content keeps its look.
 */
export const BACKGROUNDS = [
  "auto",
  "black",
  "charcoal",
  "light",
  "white",
  "orange",
  "gold",
  "image",
] as const;
/**
 * Ids the website already uses (skip link, built-in sections, menu); a link name can't repeat them.
 * Checked when a section is saved, not in the schema: the live site parses published content with
 * the schema, so adding a name here later must not make published sections disappear.
 */
export const RESERVED_ANCHORS: ReadonlySet<string> = new Set([
  "main",
  "beans",
  "roast",
  "business",
  "telegram",
  "visit",
  "mobile-menu",
  "visit-us",
  "origin",
]);

export const sectionDesignSchema = z
  .object({
    background: z.enum(BACKGROUNDS).default("auto"),
    /** Storage key; used when background = "image". */
    backgroundImage: optionalImage,
    /** How dark the layer over a background image is, in percent. */
    overlay: z.number().int().min(0).max(90).default(55),
    spacing: z.enum(["auto", "none", "small", "medium", "large", "xlarge"]).default("auto"),
    align: z.enum(["auto", "left", "center"]).default("auto"),
    headingSize: z.enum(["auto", "small", "large", "xlarge"]).default("auto"),
    animation: z.enum(["auto", "fade", "zoom", "none"]).default("auto"),
    /** Lets links like #story jump to this section. */
    anchor: z
      .string()
      .trim()
      .toLowerCase()
      .max(40)
      .regex(/^[a-z0-9-]*$/, "Use lowercase letters, numbers and dashes only")
      .default(""),
    hideOn: z.enum(["none", "mobile", "desktop"]).default("none"),
  })
  .default({
    background: "auto",
    backgroundImage: null,
    overlay: 55,
    spacing: "auto",
    align: "auto",
    headingSize: "auto",
    animation: "auto",
    anchor: "",
    hideOn: "none",
  });
export type SectionDesign = z.infer<typeof sectionDesignSchema>;

/** How a section's main image sits in its frame. "auto" keeps each section's original look. */
export const imageStyleSchema = z
  .object({
    /** Focus point in percent from the left / top: the part of the photo that is never cropped. */
    focusX: z.number().int().min(0).max(100).default(50),
    focusY: z.number().int().min(0).max(100).default(50),
    fit: z.enum(["cover", "contain"]).default("cover"),
    size: z.enum(["small", "medium", "large", "xlarge"]).default("medium"),
    shape: z.enum(["auto", "square", "portrait", "tall", "landscape", "wide", "circle"]).default("auto"),
    corners: z.enum(["auto", "none", "small", "large"]).default("auto"),
    /** Darkness over the photo when it fills the section (hero "Full-screen photo"). */
    overlay: z.number().int().min(0).max(90).default(45),
  })
  .default({
    focusX: 50,
    focusY: 50,
    fit: "cover",
    size: "medium",
    shape: "auto",
    corners: "auto",
    overlay: 45,
  });
export type ImageStyle = z.infer<typeof imageStyleSchema>;

const focus = z.number().int().min(0).max(100).default(50);

/** A section's own fields plus the shared design controls. */
const section = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, design: sectionDesignSchema });

/** A story chapter: shown or switched off. */
const chapterSwitch = z.enum(["on", "off"]).default("on");

export const sectionSchemas = {
  hero: section({
    eyebrow: text(60).default("New harvest"),
    title: text(80).min(1).default("Yirgacheffe."),
    subtitle: text(160).default("Bright. Floral. Ridiculously fresh."),
    primaryLabel: text(30).default("Buy"),
    primaryHref: link.default("/beans/yirgacheffe"),
    secondaryLabel: text(30).default("Learn more"),
    secondaryHref: link.default("#beans"),
    image: optionalImage,
    /** centered = text above a framed photo; split = text beside the photo; cover = photo fills the section. */
    layout: z.enum(["centered", "split", "cover"]).default("centered"),
    imageStyle: imageStyleSchema,
  }),
  product_tiles: section({
    title: text(80).default("Choose your origin."),
    /** Product slugs to show, in order. Empty = all active products. */
    productSlugs: z.array(z.string().max(80)).max(12).default([]),
    /** carousel = one row that scrolls sideways (title shown); grid = tiles that wrap (title for screen readers). */
    layout: z.enum(["carousel", "grid"]).default("carousel"),
  }),
  roast_compare: section({
    title: text(80).min(1).default("Which roast is right for you?"),
  }),
  banner: section({
    eyebrow: text(60).default(""),
    title: text(100).min(1).default("Something new is brewing."),
    text: text(240).default(""),
    buttonLabel: text(30).default(""),
    buttonHref: link.default(""),
    tone: z.enum(["dark", "light", "accent", "gold"]).default("dark"),
    image: optionalImage,
    imageSide: z.enum(["left", "right"]).default("right"),
    imageStyle: imageStyleSchema,
  }),
  text_image: section({
    eyebrow: text(60).default(""),
    title: text(100).min(1).default("Our story."),
    body: text(1500).default(""),
    image: optionalImage,
    imageSide: z.enum(["left", "right"]).default("left"),
    imageStyle: imageStyleSchema,
  }),
  gallery: section({
    title: text(80).default(""),
    images: z
      .array(
        z.object({ image: z.string().max(500), alt: text(120).default(""), focusX: focus, focusY: focus }),
      )
      .max(9)
      .default([]),
    /** grid = even tiles; mosaic = first photo large; strip = one row that scrolls sideways. */
    layout: z.enum(["grid", "mosaic", "strip"]).default("grid"),
    columns: z.enum(["2", "3", "4"]).default("3"),
    shape: z.enum(["square", "portrait", "landscape", "wide"]).default("square"),
  }),
  business: section({
    eyebrow: text(60).default("LENS for Business"),
    title: text(80).min(1).default("Your café. Our beans."),
    text: text(240).default("Bulk orders from 5kg for cafés, offices and resellers."),
  }),
  telegram: section({
    eyebrow: text(60).default("LENS on Telegram"),
    title: text(80).min(1).default("Order in two taps."),
    text: text(200).default("Delivery or pickup. Live order updates in chat."),
    buttonLabel: text(30).default("Open the Mini App"),
    image: optionalImage,
    imageStyle: imageStyleSchema,
  }),
  faq: section({
    title: text(80).default("Questions."),
    items: z
      .array(z.object({ q: text(200).min(1), a: text(1000).min(1) }))
      .max(20)
      .default([]),
  }),
  visit: section({
    title: text(80).min(1).default("Come smell the roastery."),
  }),
  features: section({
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
  testimonials: section({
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
  stats: section({
    title: text(80).default(""),
    items: z
      .array(z.object({ value: text(20).min(1, "Required"), label: text(60).min(1, "Required") }))
      .max(4)
      .default([]),
  }),
  /**
   * The homepage's 3D coffee story, told as visitors scroll: every coffee's bag on a turning
   * ring, then the coffee in focus steps out, shows its facts, is brewed in a jebena and poured
   * into a cini, and ends in a lineup to buy from. All of it comes from the coffees themselves,
   * so nothing here is invented; staff write only the opening headline.
   */
  origin_3d: section({
    eyebrow: text(60).default("From the highlands"),
    title: text(80).min(1).default("Grown where the clouds sit."),
    text: text(200).default(""),
    /** Coffees in the story, in this order; empty = every coffee on sale, in shop order. */
    productSlugs: z
      .array(z.string().max(80))
      .max(12)
      .default([])
      // Each coffee once (a repeat would show the same bag twice).
      .transform((slugs) => [...new Set(slugs)]),
    /** Coffee the ring starts on; empty = the first coffee in the story. */
    productSlug: text(80).default(""),
    buttonLabel: text(30).default("See this coffee"),
    /** The stage's big words while a coffee is out (the first word on its own line), and the line
     * under them. */
    stageWords: text(24).min(1).default("Coffee Arabica"),
    stageLine: text(60).default("From the land of origin"),
    /** Each chapter after the ring can be switched off (it is skipped, and the page is shorter). */
    chapterStep: chapterSwitch,
    chapterFacts: chapterSwitch,
    chapterStorm: chapterSwitch,
    chapterBrew: chapterSwitch,
    chapterLineup: chapterSwitch,
    /** The coffee ceremony's words: a line above, then each step's word and its line. */
    brewEyebrow: text(60).default("The Ethiopian coffee ceremony"),
    brewWord1: text(24).min(1).default("Ground."),
    brewLine1: text(160).default("Roasted beans, ground fresh."),
    brewWord2: text(24).min(1).default("Brewed."),
    brewLine2: text(160).default("In a clay jebena, the way coffee is made at home across Ethiopia."),
    brewWord3: text(24).min(1).default("Poured."),
    brewLine3: text(160).default("From high, into a small cini. Three rounds follow: abol, tona and baraka."),
    /** The lineup's heading; empty = automatic ("Four coffees. One roastery."). */
    lineupTitle: text(80).default(""),
    /** The short origin story after the 3D (an empty line starts a new paragraph). */
    chapterOrigin: chapterSwitch,
    originEyebrow: text(40).default("Origin"),
    originTitle: text(60).min(1).default("Where Arabica began"),
    originText: text(800).default(
      "Arabica coffee comes from the forests of Ethiopia. It is still part of every day here, from the slow buna ceremony to the cup poured for a guest.\n\nLENS roasts 100% Ethiopian Arabica in Addis Ababa, so the cup you pour tastes like the one served at home.",
    ),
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
  origin_3d: {
    label: "3D coffee story",
    description: "Every coffee's 3D bag, from a turning ring to a poured cup, as people scroll",
  },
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
