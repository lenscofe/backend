import { z } from "zod";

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
});

export type ShopSettings = z.infer<typeof shopSettingsSchema>;

export const defaultShopSettings: ShopSettings = shopSettingsSchema.parse({});
