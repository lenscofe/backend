import { z } from "zod";
import { link } from "./sections";

const footerLinkSchema = z.object({
  label: z.string().trim().min(1, "Required").max(40),
  href: link.refine((v) => v !== "", { message: "Required" }),
});

const DEFAULT_FOOTER_COLUMNS = [
  {
    title: "Shop",
    links: [
      { label: "Beans", href: "/#beans" },
      { label: "Compare roasts", href: "/#roast" },
      { label: "Business", href: "/#business" },
      { label: "Visit", href: "/#visit" },
      { label: "Your bag", href: "/bag" },
    ],
  },
];

/** Everything the website footer shows besides contact details (those come from the settings above). */
export const footerSettingsSchema = z.object({
  /** Big line at the top of the footer. Line breaks are kept. */
  headline: z.string().trim().max(100).default("Fresh Ethiopian coffee,\nroasted in Addis Ababa."),
  text: z
    .string()
    .trim()
    .max(240)
    .default("Whole-bean Ethiopian coffee, roasted in Addis Ababa. Whole beans only. Never pre-ground."),
  buttonLabel: z.string().trim().max(30).default("Order on Telegram"),
  /** Empty = open the Telegram Mini App (when the bot is set up). */
  buttonHref: link.default(""),
  /** Shows "Open now" / "Closed now" when the opening hours can be read, e.g. "Mon–Sat · 8:00–19:00". */
  showOpenNow: z.boolean().default(true),
  columns: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Required").max(30),
        links: z.array(footerLinkSchema).max(8).default([]),
      }),
    )
    .max(3)
    .default(DEFAULT_FOOTER_COLUMNS),
  /** Adds a column with the custom pages (e.g. Our story). */
  showPages: z.boolean().default(true),
  showSocials: z.boolean().default(true),
  /** The full-width LENS logo at the bottom. */
  bigWordmark: z.boolean().default(true),
  note: z.string().trim().max(120).default("Roasted in Ethiopia."),
});

export type FooterSettings = z.infer<typeof footerSettingsSchema>;

export const shopSettingsSchema = z.object({
  shopName: z.string().trim().min(1).max(60).default("LENS Coffee"),
  address: z.string().trim().max(200).default(""),
  city: z.string().trim().max(60).default("Addis Ababa"),
  openingHours: z.string().trim().max(120).default("Mon–Sat · 8:00–19:00"),
  phone: z.string().trim().max(30).default(""),
  telegramUsername: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v.replace(/^@/, ""))
    .default(""),
  instagramUsername: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v.replace(/^@/, ""))
    .default(""),
  tiktokUsername: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v.replace(/^@/, ""))
    .default(""),
  mapUrl: z.union([z.url(), z.literal("")]).default(""),
  deliveryFeeCents: z.number().int().min(0).max(10_000_00).default(150_00),
  /** Orders at or above this subtotal get free delivery. 0 = never free. */
  freeDeliveryThresholdCents: z.number().int().min(0).max(1_000_000_00).default(0),
  deliveryAreas: z.string().trim().max(400).default(""),
  pickupReadyText: z.string().trim().max(80).default("Ready in about 1 hour"),
  announcement: z
    .object({
      enabled: z.boolean().default(false),
      text: z.string().trim().max(140).default(""),
    })
    .default({ enabled: false, text: "" }),
  acceptingOrders: z.boolean().default(true),
  footer: footerSettingsSchema.default(footerSettingsSchema.parse({})),
});

/**
 * What "save Shop info" accepts. The footer has its own save (PUT /admin/settings/footer), so it is
 * optional here: when it's left out — as the Shop info screen and older admins do — the saved footer
 * is kept instead of being reset to the defaults.
 */
export const shopSettingsInputSchema = shopSettingsSchema.extend({ footer: footerSettingsSchema.optional() });

export type ShopSettings = z.infer<typeof shopSettingsSchema>;

export const defaultShopSettings: ShopSettings = shopSettingsSchema.parse({});
