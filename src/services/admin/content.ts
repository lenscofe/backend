import { and, asc, eq, max, ne, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { pageSections, shopSettings } from "../../db/schema";
import {
  defaultSectionContent,
  parseSectionContent,
  type SectionContent,
  type SectionType,
} from "../../lib/content/sections";
import { shopSettingsSchema, type ShopSettings } from "../../lib/content/settings";

export interface DraftSection {
  id: string;
  type: SectionType;
  content: SectionContent;
  visible: boolean;
  position: number;
  isLive: boolean;
  /** True when the draft differs from what's published. */
  changed: boolean;
}

export async function listDraftSections(page = "home"): Promise<DraftSection[]> {
  const rows = await db
    .select()
    .from(pageSections)
    .where(and(eq(pageSections.page, page), eq(pageSections.draftDeleted, false)))
    .orderBy(asc(pageSections.draftPosition));
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    content: r.draftContent,
    visible: r.draftVisible,
    position: r.draftPosition,
    isLive: r.isLive,
    changed:
      !r.isLive ||
      r.draftVisible !== r.visible ||
      r.draftPosition !== r.position ||
      JSON.stringify(r.draftContent) !== JSON.stringify(r.content),
  }));
}

export async function getDraftSection(id: string) {
  const row = await db.query.pageSections.findFirst({ where: eq(pageSections.id, id) });
  if (!row || row.draftDeleted) return null;
  return {
    id: row.id,
    type: row.type,
    content: row.draftContent,
    visible: row.draftVisible,
    isLive: row.isLive,
  };
}

/** Number of unpublished changes (edits, new sections, deletions, reorders). */
export async function pendingChangeCount(page = "home"): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pageSections)
    .where(
      and(
        eq(pageSections.page, page),
        or(
          eq(pageSections.isLive, false),
          eq(pageSections.draftDeleted, true),
          ne(pageSections.draftVisible, pageSections.visible),
          ne(pageSections.draftPosition, pageSections.position),
          sql`${pageSections.draftContent} <> ${pageSections.content}`,
        ),
      ),
    );
  return row?.n ?? 0;
}

export async function addSection(type: SectionType, userId: string, page = "home"): Promise<string> {
  const [{ top }] = await db
    .select({ top: max(pageSections.draftPosition) })
    .from(pageSections)
    .where(eq(pageSections.page, page));
  const position = (top ?? -1) + 1;
  const content = defaultSectionContent(type);
  const [row] = await db
    .insert(pageSections)
    .values({
      page,
      type,
      content,
      draftContent: content,
      position,
      draftPosition: position,
      isLive: false,
      updatedBy: userId,
    })
    .returning({ id: pageSections.id });
  return row.id;
}

export async function updateSectionDraft(id: string, rawContent: unknown, visible: boolean, userId: string) {
  const row = await db.query.pageSections.findFirst({
    where: eq(pageSections.id, id),
    columns: { type: true },
  });
  if (!row) throw new Error("Section not found");
  const content = parseSectionContent(row.type, rawContent);
  await db
    .update(pageSections)
    .set({ draftContent: content, draftVisible: visible, updatedBy: userId })
    .where(eq(pageSections.id, id));
}

export async function setSectionVisibility(id: string, visible: boolean, userId: string) {
  await db
    .update(pageSections)
    .set({ draftVisible: visible, updatedBy: userId })
    .where(eq(pageSections.id, id));
}

/** Swaps a section with its neighbour in draft order. */
export async function moveSection(id: string, direction: "up" | "down", page = "home") {
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: pageSections.id, pos: pageSections.draftPosition })
      .from(pageSections)
      .where(and(eq(pageSections.page, page), eq(pageSections.draftDeleted, false)))
      .orderBy(asc(pageSections.draftPosition))
      .for("update");
    const i = rows.findIndex((r) => r.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i === -1 || j < 0 || j >= rows.length) return;
    // Normalise positions to 0..n-1, then swap.
    const order = rows.map((r) => r.id);
    [order[i], order[j]] = [order[j], order[i]];
    for (let k = 0; k < order.length; k++) {
      await tx.update(pageSections).set({ draftPosition: k }).where(eq(pageSections.id, order[k]));
    }
  });
}

/** Never-published sections are removed outright; published ones are marked and removed on publish. */
export async function deleteSection(id: string, userId: string) {
  const row = await db.query.pageSections.findFirst({
    where: eq(pageSections.id, id),
    columns: { isLive: true },
  });
  if (!row) return;
  if (!row.isLive) {
    await db.delete(pageSections).where(eq(pageSections.id, id));
  } else {
    await db
      .update(pageSections)
      .set({ draftDeleted: true, updatedBy: userId })
      .where(eq(pageSections.id, id));
  }
}

/** Publishes every draft change of a page atomically. */
export async function publishPage(userId: string, page = "home") {
  await db.transaction(async (tx) => {
    await tx
      .delete(pageSections)
      .where(and(eq(pageSections.page, page), eq(pageSections.draftDeleted, true)));
    await tx
      .update(pageSections)
      .set({
        content: sql`${pageSections.draftContent}`,
        visible: sql`${pageSections.draftVisible}`,
        position: sql`${pageSections.draftPosition}`,
        isLive: true,
        publishedAt: new Date(),
        updatedBy: userId,
      })
      .where(eq(pageSections.page, page));
  });
}

/** Throws away unpublished edits and restores the live version. */
export async function discardDrafts(page = "home") {
  await db.transaction(async (tx) => {
    await tx.delete(pageSections).where(and(eq(pageSections.page, page), eq(pageSections.isLive, false)));
    await tx
      .update(pageSections)
      .set({
        draftContent: sql`${pageSections.content}`,
        draftVisible: sql`${pageSections.visible}`,
        draftPosition: sql`${pageSections.position}`,
        draftDeleted: false,
      })
      .where(eq(pageSections.page, page));
  });
}

export async function saveShopSettings(input: unknown, userId: string): Promise<ShopSettings> {
  const data = shopSettingsSchema.parse(input);
  await db
    .insert(shopSettings)
    .values({ id: 1, data, updatedBy: userId })
    .onConflictDoUpdate({ target: shopSettings.id, set: { data, updatedBy: userId } });
  return data;
}
