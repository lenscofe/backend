import { and, asc, eq, max, ne, or, sql } from "drizzle-orm";
import { db, type Tx } from "../../db";
import { ApiError } from "../../lib/errors";
import { pageSections, shopSettings, sitePages } from "../../db/schema";
import { HOME_PAGE, type PageMeta } from "../../lib/content/pages";
import {
  defaultSectionContent,
  parseSectionContent,
  RESERVED_ANCHORS,
  type SectionContent,
  type SectionType,
} from "../../lib/content/sections";
import {
  defaultShopSettings,
  footerSettingsSchema,
  shopSettingsInputSchema,
  shopSettingsSchema,
  type ShopSettings,
} from "../../lib/content/settings";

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
    columns: { type: true, page: true },
  });
  if (!row) throw new Error("Section not found");
  const content = parseSectionContent(row.type, rawContent);
  const anchor = content.design.anchor;
  if (RESERVED_ANCHORS.has(anchor))
    throw anchorError("This name is already used by the website. Pick another.");
  await db.transaction(async (tx) => {
    if (anchor) {
      // A link name (#story) must be unique on its page, or links would only reach the first section.
      // The lock makes link-name checks on one page take turns, so two saves can't both take a name.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`lens-anchor:${row.page}`}))`);
      const [clash] = await tx
        .select({ id: pageSections.id })
        .from(pageSections)
        .where(
          and(
            eq(pageSections.page, row.page),
            ne(pageSections.id, id),
            eq(pageSections.draftDeleted, false),
            sql`${pageSections.draftContent}->'design'->>'anchor' = ${anchor}`,
          ),
        )
        .limit(1);
      if (clash) throw anchorError("Another section on this page already uses this link name. Pick another.");
    }
    await tx
      .update(pageSections)
      .set({ draftContent: content, draftVisible: visible, updatedBy: userId })
      .where(eq(pageSections.id, id));
  });
}

function anchorError(message: string) {
  return new ApiError(422, "validation_failed", "Please check the highlighted fields.", {
    "design.anchor": message,
  });
}

export async function setSectionVisibility(id: string, visible: boolean, userId: string) {
  await db
    .update(pageSections)
    .set({ draftVisible: visible, updatedBy: userId })
    .where(eq(pageSections.id, id));
}

/** Swaps a section with its neighbour in draft order, within the section's own page. */
export async function moveSection(id: string, direction: "up" | "down") {
  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ page: pageSections.page })
      .from(pageSections)
      .where(eq(pageSections.id, id));
    if (!target) return;
    const page = target.page;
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
    if (page !== HOME_PAGE) {
      await tx
        .update(sitePages)
        .set({ publishedAt: new Date(), updatedBy: userId })
        .where(eq(sitePages.slug, page));
    }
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

/**
 * Locks the settings row for the rest of the transaction (creating it first if needed) and returns
 * its saved data. Shop info and the footer are saved separately, each changing only its own part
 * under this lock, so two saves at the same moment can't undo each other.
 */
async function lockSettingsRow(tx: Tx): Promise<unknown> {
  await tx.insert(shopSettings).values({ id: 1, data: defaultShopSettings }).onConflictDoNothing();
  const [row] = await tx.select().from(shopSettings).where(eq(shopSettings.id, 1)).for("update");
  return row?.data;
}

/** Saves Shop info. The footer always stays as saved (it has its own save). */
export async function saveShopSettings(input: unknown, userId: string): Promise<ShopSettings> {
  const shopInfo = shopSettingsInputSchema.parse(input);
  return db.transaction(async (tx) => {
    const raw = (await lockSettingsRow(tx)) as { footer?: unknown } | undefined;
    // Read the footer on its own, so a bad value elsewhere in the saved copy can't throw it away.
    const saved = footerSettingsSchema.safeParse(raw?.footer ?? {});
    const data: ShopSettings = {
      ...shopInfo,
      footer: saved.success ? saved.data : defaultShopSettings.footer,
    };
    await tx.update(shopSettings).set({ data, updatedBy: userId }).where(eq(shopSettings.id, 1));
    return data;
  });
}

/** Saves only the footer, keeping every Shop info field as saved. */
export async function saveFooterSettings(input: unknown, userId: string): Promise<ShopSettings> {
  const footer = footerSettingsSchema.parse(input);
  return db.transaction(async (tx) => {
    const saved = shopSettingsSchema.safeParse(await lockSettingsRow(tx));
    if (!saved.success) {
      // Never fill the rest with defaults: that would reset the delivery fee and contact details.
      throw new ApiError(
        409,
        "conflict",
        "The footer wasn't saved because the saved shop settings can't be read. Ask a developer to check them.",
      );
    }
    const data: ShopSettings = { ...saved.data, footer };
    await tx.update(shopSettings).set({ data, updatedBy: userId }).where(eq(shopSettings.id, 1));
    return data;
  });
}

/* ── Custom pages ──────────────────────────────────────── */

export interface AdminPage extends PageMeta {
  slug: string;
  /** Null until the first publish: the page is not on the website yet. */
  publishedAt: Date | null;
  sectionCount: number;
  pendingChanges: number;
}

export async function listPagesForAdmin(): Promise<AdminPage[]> {
  const rows = await db.select().from(sitePages).orderBy(asc(sitePages.sortOrder), asc(sitePages.title));
  return Promise.all(rows.map(toAdminPage));
}

export async function getPageForAdmin(slug: string): Promise<AdminPage | null> {
  const row = await db.query.sitePages.findFirst({ where: eq(sitePages.slug, slug) });
  return row ? toAdminPage(row) : null;
}

async function toAdminPage(row: typeof sitePages.$inferSelect): Promise<AdminPage> {
  const [[count], pendingChanges] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(pageSections)
      .where(and(eq(pageSections.page, row.slug), eq(pageSections.draftDeleted, false))),
    pendingChangeCount(row.slug),
  ]);
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    showInNav: row.showInNav,
    navLabel: row.navLabel,
    visible: row.visible,
    sortOrder: row.sortOrder,
    publishedAt: row.publishedAt,
    sectionCount: count?.n ?? 0,
    pendingChanges,
  };
}

export async function pageExists(slug: string): Promise<boolean> {
  if (slug === HOME_PAGE) return true;
  const row = await db.query.sitePages.findFirst({
    where: eq(sitePages.slug, slug),
    columns: { slug: true },
  });
  return Boolean(row);
}

/** Creates an unpublished page with a starter hero section. Returns false if the slug is taken. */
export async function createPage(slug: string, title: string, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(sitePages)
      .values({ slug, title, updatedBy: userId })
      .onConflictDoNothing()
      .returning({ slug: sitePages.slug });
    if (inserted.length === 0) return false;
    const hero = {
      ...defaultSectionContent("hero"),
      eyebrow: "",
      title,
      subtitle: "",
      primaryLabel: "Shop the beans",
      primaryHref: "/#beans",
      secondaryLabel: "",
      secondaryHref: "",
    };
    await tx.insert(pageSections).values({
      page: slug,
      type: "hero",
      content: hero,
      draftContent: hero,
      position: 0,
      draftPosition: 0,
      isLive: false,
      updatedBy: userId,
    });
    return true;
  });
}

/** Saves title, description and menu settings (live immediately). */
export async function updatePageMeta(slug: string, meta: PageMeta, userId: string): Promise<boolean> {
  const rows = await db
    .update(sitePages)
    .set({ ...meta, updatedBy: userId })
    .where(eq(sitePages.slug, slug))
    .returning({ slug: sitePages.slug });
  return rows.length > 0;
}

/** Deletes a page and all its sections. */
export async function deletePage(slug: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(pageSections).where(eq(pageSections.page, slug));
    await tx.delete(sitePages).where(eq(sitePages.slug, slug));
  });
}
