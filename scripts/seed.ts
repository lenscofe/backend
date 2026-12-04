/**
 * Seeds a fresh database with the LENS catalogue, homepage sections, shop settings
 * and the first owner account. Safe to run more than once: existing data is left alone.
 *
 *   npm run db:seed
 */
import "../src/config/load-dotenv";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { defaultSectionContent, type SectionType } from "../src/lib/content/sections";
import { shopSettingsSchema } from "../src/lib/content/settings";

const client = postgres(process.env.DATABASE_URL!, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "require" ? "require" : undefined,
});
const db = drizzle(client, { schema, casing: "snake_case" });

const PRODUCTS = [
  {
    slug: "yirgacheffe",
    name: "Yirgacheffe",
    roast: "light" as const,
    region: "Gedeo Zone, Yirgacheffe",
    process: "Washed",
    altitude: "1,900–2,200 m",
    variety: "Heirloom",
    tagline: "Jasmine. Bergamot. Lemon.",
    tastingNotes: ["Jasmine", "Bergamot", "Lemon"],
    description: "Bright and floral, with a tea-like body. Our most delicate coffee — best as pour-over.",
    bagColor: "#C9A27A",
    sortOrder: 1,
    prices: [90000, 170000, 320000],
  },
  {
    slug: "guji",
    name: "Guji",
    roast: "medium" as const,
    region: "Guji Zone, Oromia",
    process: "Natural",
    altitude: "1,950–2,300 m",
    variety: "Heirloom",
    tagline: "Blueberry. Dark chocolate.",
    tastingNotes: ["Blueberry", "Dark chocolate", "Red wine"],
    description: "Sun-dried cherries give this lot a jammy sweetness and a long, wine-like finish.",
    bagColor: "#3B2418",
    sortOrder: 2,
    prices: [95000, 180000, 340000],
  },
  {
    slug: "sidama",
    name: "Sidama",
    roast: "medium" as const,
    region: "Sidama",
    process: "Washed",
    altitude: "1,800–2,100 m",
    variety: "Heirloom",
    tagline: "Honey. Stone fruit. Cocoa.",
    tastingNotes: ["Honey", "Stone fruit", "Cocoa"],
    description: "Round and sweet — the all-rounder for French press, moka pot and filter.",
    bagColor: "#6B3F2A",
    sortOrder: 3,
    prices: [85000, 160000, 300000],
  },
  {
    slug: "espresso",
    name: "Espresso",
    roast: "dark" as const,
    region: "House blend",
    process: "Washed & natural",
    altitude: null,
    variety: "Heirloom blend",
    tagline: "Caramel. Toasted nut. Bold.",
    tastingNotes: ["Caramel", "Toasted nut", "Cocoa"],
    description: "Built for espresso and milk drinks: heavy body, low acidity, thick crema.",
    bagColor: "#2A1A12",
    sortOrder: 4,
    prices: [80000, 150000, 280000],
  },
];

const SIZES = [250, 500, 1000];

const HOME_SECTIONS: { type: SectionType; visible?: boolean; content?: Record<string, unknown> }[] = [
  { type: "hero" },
  { type: "product_tiles" },
  { type: "roast_compare" },
  {
    type: "banner",
    visible: false,
    content: {
      eyebrow: "LENS Reserve · Limited",
      title: "Reserve. Only 500 made.",
      text: "Our rarest micro-lot of the season, in a numbered gift box.",
      buttonLabel: "Reserve yours",
      buttonHref: "/beans/guji",
      tone: "gold",
    },
  },
  {
    type: "text_image",
    content: {
      eyebrow: "Our story",
      title: "Grown at the edge of the clouds.",
      body: "We work directly with washing stations in Yirgacheffe, Guji and Sidama, roast in small batches in Addis Ababa and pack within 48 hours. Every bag carries its roast date.",
    },
  },
  { type: "business" },
  { type: "telegram" },
  { type: "visit" },
];

async function seedProducts() {
  const existing = await db.select({ id: schema.products.id }).from(schema.products).limit(1);
  if (existing.length) return console.log("• products already seeded");
  for (const { prices, ...p } of PRODUCTS) {
    const [row] = await db.insert(schema.products).values(p).returning({ id: schema.products.id });
    await db.insert(schema.productVariants).values(
      SIZES.map((sizeGrams, i) => ({
        productId: row.id,
        sizeGrams,
        priceCents: prices[i],
        stock: 40,
        sku: `${p.slug}-${sizeGrams}`.toUpperCase(),
      })),
    );
  }
  console.log(`✓ ${PRODUCTS.length} products`);
}

async function seedSections() {
  const existing = await db.select({ id: schema.pageSections.id }).from(schema.pageSections).limit(1);
  if (existing.length) return console.log("• homepage sections already seeded");
  await db.insert(schema.pageSections).values(
    HOME_SECTIONS.map((s, i) => {
      const content = { ...defaultSectionContent(s.type), ...s.content } as never;
      const visible = s.visible ?? true;
      return {
        page: "home",
        type: s.type,
        content,
        draftContent: content,
        visible,
        draftVisible: visible,
        position: i,
        draftPosition: i,
        isLive: true,
        publishedAt: new Date(),
      };
    }),
  );
  console.log(`✓ ${HOME_SECTIONS.length} homepage sections`);
}

async function seedSettings() {
  const data = shopSettingsSchema.parse({
    address: "[Street address], Bole",
    phone: "+251 9XX XXX XXX",
    telegramUsername: process.env.TELEGRAM_BOT_USERNAME ?? "lens_coffee_bot",
    instagramUsername: "lens.coffee",
    deliveryAreas: "Bole, Kazanchis, CMC, Sarbet, Piassa",
  });
  await db.insert(schema.shopSettings).values({ id: 1, data }).onConflictDoNothing();
  console.log("✓ shop settings");
}

async function seedOwner() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password)
    return console.log("• SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set, skipping owner");
  if (password.length < 10) throw new Error("SEED_ADMIN_PASSWORD must be at least 10 characters");
  const found = await db.query.user.findFirst({ where: eq(schema.user.email, email) });
  if (found) return console.log(`• owner ${email} already exists`);
  const userId = randomUUID();
  await db
    .insert(schema.user)
    .values({ id: userId, name: "LENS Owner", email, emailVerified: true, role: "owner" });
  await db.insert(schema.account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: await hashPassword(password),
  });
  console.log(`✓ owner account ${email}`);
}

async function main() {
  await seedProducts();
  await seedSections();
  await seedSettings();
  await seedOwner();
}

main()
  .catch((err) => {
    console.error("✗ seed failed", err);
    process.exitCode = 1;
  })
  .finally(() => client.end());
