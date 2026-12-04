import { and, asc, eq } from "drizzle-orm";
import { db } from "../db";
import { pageSections, shopSettings } from "../db/schema";
import { parseSectionContent, type SectionContent, type SectionType } from "../lib/content/sections";
import { defaultShopSettings, shopSettingsSchema, type ShopSettings } from "../lib/content/settings";
import { log } from "../lib/logger";
import { mediaUrl } from "./storage";

export interface LiveSection {
  id: string;
  type: SectionType;
  content: SectionContent;
}

/** Image fields in sections hold storage keys; public responses carry absolute URLs instead. */
export function withMediaUrls(content: SectionContent): SectionContent {
  const c = { ...(content as Record<string, unknown>) };
  if (typeof c.image === "string") c.image = mediaUrl(c.image);
  if (Array.isArray(c.images)) {
    c.images = (c.images as { image: string; alt: string }[]).map((i) => ({
      ...i,
      image: mediaUrl(i.image) ?? "",
    }));
  }
  return c as SectionContent;
}

/** Every storage key referenced by a section, mapped to its public URL (admin image previews). */
export function mediaPreviews(content: SectionContent): Record<string, string> {
  const c = content as Record<string, unknown>;
  const keys = [
    typeof c.image === "string" ? c.image : null,
    ...(Array.isArray(c.images) ? (c.images as { image: string }[]).map((i) => i.image) : []),
  ].filter((k): k is string => Boolean(k));
  return Object.fromEntries(keys.map((k) => [k, mediaUrl(k)!]));
}

/** Published, visible sections of a page in order. Invalid rows are skipped and logged. */
export async function getLiveSections(page = "home"): Promise<LiveSection[]> {
  const rows = await db
    .select()
    .from(pageSections)
    .where(and(eq(pageSections.page, page), eq(pageSections.isLive, true), eq(pageSections.visible, true)))
    .orderBy(asc(pageSections.position));

  const out: LiveSection[] = [];
  for (const row of rows) {
    try {
      out.push({
        id: row.id,
        type: row.type,
        content: withMediaUrls(parseSectionContent(row.type, row.content)),
      });
    } catch (err) {
      log.error("skipping invalid section", { sectionId: row.id, type: row.type, err });
    }
  }
  return out;
}

/** Always read fresh: order pricing must never use a stale delivery fee. */
export async function readShopSettings(): Promise<ShopSettings> {
  const row = await db.query.shopSettings.findFirst({ where: eq(shopSettings.id, 1) });
  if (!row) return defaultShopSettings;
  const parsed = shopSettingsSchema.safeParse(row.data);
  return parsed.success ? parsed.data : defaultShopSettings;
}
