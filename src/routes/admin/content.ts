import { createRoute, z } from "@hono/zod-openapi";
import { ZodError } from "zod";
import { createPageSchema, HOME_PAGE, pageKeySchema, pageMetaSchema } from "../../lib/content/pages";
import { parseSectionContent, SECTION_META, SECTION_TYPES, sectionSummary } from "../../lib/content/sections";
import { footerSettingsSchema, shopSettingsInputSchema } from "../../lib/content/settings";
import { ApiError } from "../../lib/errors";
import { fieldErrors } from "../../lib/validation";
import type { StaffEnv } from "../../middleware/auth";
import { body, errors, iso, json, router } from "../../openapi/route";
import {
  AdminPageSchema,
  DraftSectionSchema,
  IdParam,
  OkSchema,
  PageQuery,
  PageSlugParam,
  SectionDetailSchema,
  SectionTypeInfoSchema,
  SectionTypeSchema,
  ShopSettingsSchema,
  UploadTicketSchema,
} from "../../openapi/schemas";
import {
  addSection,
  createPage,
  deletePage,
  deleteSection,
  discardDrafts,
  getDraftSection,
  getPageForAdmin,
  listDraftSections,
  listPagesForAdmin,
  moveSection,
  pageExists,
  pendingChangeCount,
  publishPage,
  saveFooterSettings,
  saveShopSettings,
  setSectionVisibility,
  updatePageMeta,
  updateSectionDraft,
  type AdminPage,
} from "../../services/admin/content";
import { mediaPreviews, readShopSettings } from "../../services/content";
import { revalidateWeb, TAGS } from "../../services/revalidate";
import { createImageUpload, isAllowedImageType, MAX_IMAGE_BYTES } from "../../services/storage";

export const adminContentRoutes = router<StaffEnv>();
const tags = ["Admin · Website"];
const security = [{ StaffSession: [] }];

function rethrowValidation(err: unknown): never {
  if (err instanceof ZodError) {
    throw new ApiError(422, "validation_failed", "Please check the highlighted fields.", fieldErrors(err));
  }
  throw err;
}

/** Validates a `?page=` value and checks the page exists. */
async function resolvePage(raw: string): Promise<string> {
  const parsed = pageKeySchema.safeParse(raw);
  if (!parsed.success || !(await pageExists(parsed.data))) {
    throw new ApiError(404, "not_found", "Page not found");
  }
  return parsed.data;
}

const toAdminPageJson = (p: AdminPage) => ({ ...p, publishedAt: p.publishedAt ? iso(p.publishedAt) : null });

/* ── Sections (draft → publish) ────────────────────────── */

adminContentRoutes.openapi(
  createRoute({
    method: "get",
    path: "/section-types",
    tags,
    security,
    summary: "Section types staff can add, with labels",
    responses: { 200: json(z.object({ types: z.array(SectionTypeInfoSchema) })), ...errors(401) },
  }),
  (c) => c.json({ types: SECTION_TYPES.map((type) => ({ type, ...SECTION_META[type] })) }, 200),
);

adminContentRoutes.openapi(
  createRoute({
    method: "get",
    path: "/sections",
    tags,
    security,
    summary: "Draft sections of a page in order, and the number of unpublished changes",
    request: { query: PageQuery },
    responses: {
      200: json(z.object({ sections: z.array(DraftSectionSchema), pendingChanges: z.int() })),
      ...errors(401, 404),
    },
  }),
  async (c) => {
    const page = await resolvePage(c.req.valid("query").page);
    const [sections, pendingChanges] = await Promise.all([listDraftSections(page), pendingChangeCount(page)]);
    return c.json(
      {
        sections: sections.map((s) => ({
          ...s,
          content: s.content as Record<string, unknown>,
          summary: sectionSummary(s.type, s.content),
        })),
        pendingChanges,
      },
      200,
    );
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "post",
    path: "/sections",
    tags,
    security,
    summary: "Add a section to a page (as a draft, at the end, with default content)",
    request: { query: PageQuery, ...body(z.object({ type: SectionTypeSchema })) },
    responses: { 200: json(z.object({ id: z.uuid() })), ...errors(401, 404, 422) },
  }),
  async (c) => {
    const page = await resolvePage(c.req.valid("query").page);
    return c.json({ id: await addSection(c.req.valid("json").type, c.var.staff.user.id, page) }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "get",
    path: "/sections/{id}",
    tags,
    security,
    summary: "One section's draft content for the editor",
    request: { params: IdParam },
    responses: { 200: json(SectionDetailSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const s = await getDraftSection(c.req.valid("param").id);
    if (!s) throw new ApiError(404, "not_found", "Section not found");
    // Fill in defaults for fields added after the draft was saved (e.g. design controls), so the
    // editor always starts from a complete shape. A draft that no longer parses is returned as is.
    let content = s.content;
    try {
      content = parseSectionContent(s.type, s.content);
    } catch {
      /* keep the stored draft */
    }
    return c.json(
      {
        ...s,
        content: content as Record<string, unknown>,
        previews: mediaPreviews(content),
      },
      200,
    );
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "put",
    path: "/sections/{id}",
    tags,
    security,
    summary: "Save a section's draft. Content is validated against its type's schema.",
    request: {
      params: IdParam,
      ...body(z.object({ content: z.record(z.string(), z.unknown()), visible: z.boolean() })),
    },
    responses: { 200: json(OkSchema), ...errors(401, 404, 422) },
  }),
  async (c) => {
    const { content, visible } = c.req.valid("json");
    try {
      await updateSectionDraft(c.req.valid("param").id, content, visible, c.var.staff.user.id);
    } catch (err) {
      if (err instanceof Error && err.message === "Section not found") {
        throw new ApiError(404, "not_found", "Section not found");
      }
      rethrowValidation(err);
    }
    return c.json({ ok: true as const }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "patch",
    path: "/sections/{id}/visibility",
    tags,
    security,
    summary: "Show or hide a section (draft)",
    request: { params: IdParam, ...body(z.object({ visible: z.boolean() })) },
    responses: { 200: json(OkSchema), ...errors(401, 422) },
  }),
  async (c) => {
    await setSectionVisibility(c.req.valid("param").id, c.req.valid("json").visible, c.var.staff.user.id);
    return c.json({ ok: true as const }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "post",
    path: "/sections/{id}/move",
    tags,
    security,
    summary: "Move a section up or down (draft)",
    request: { params: IdParam, ...body(z.object({ direction: z.enum(["up", "down"]) })) },
    responses: { 200: json(OkSchema), ...errors(401, 422) },
  }),
  async (c) => {
    await moveSection(c.req.valid("param").id, c.req.valid("json").direction);
    return c.json({ ok: true as const }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "delete",
    path: "/sections/{id}",
    tags,
    security,
    summary: "Delete a section (removed from the live site on publish)",
    request: { params: IdParam },
    responses: { 200: json(OkSchema), ...errors(401) },
  }),
  async (c) => {
    await deleteSection(c.req.valid("param").id, c.var.staff.user.id);
    return c.json({ ok: true as const }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "post",
    path: "/publish",
    tags,
    security,
    summary: "Publish every draft change of a page at once (a custom page goes live on its first publish)",
    request: { query: PageQuery },
    responses: { 200: json(OkSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const page = await resolvePage(c.req.valid("query").page);
    await publishPage(c.var.staff.user.id, page);
    revalidateWeb(TAGS.site);
    return c.json({ ok: true as const }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "post",
    path: "/discard",
    tags,
    security,
    summary: "Throw away a page's unpublished changes and restore the live version",
    request: { query: PageQuery },
    responses: { 200: json(OkSchema), ...errors(401, 404) },
  }),
  async (c) => {
    await discardDrafts(await resolvePage(c.req.valid("query").page));
    return c.json({ ok: true as const }, 200);
  },
);

/* ── Custom pages ──────────────────────────────────────── */

adminContentRoutes.openapi(
  createRoute({
    method: "get",
    path: "/pages",
    tags,
    security,
    summary: "Custom pages (the homepage is not listed)",
    responses: { 200: json(z.object({ pages: z.array(AdminPageSchema) })), ...errors(401) },
  }),
  async (c) => c.json({ pages: (await listPagesForAdmin()).map(toAdminPageJson) }, 200),
);

adminContentRoutes.openapi(
  createRoute({
    method: "post",
    path: "/pages",
    tags,
    security,
    summary: "Create a custom page (unpublished, with a starter hero section)",
    request: body(createPageSchema),
    responses: { 200: json(AdminPageSchema), ...errors(401, 409, 422) },
  }),
  async (c) => {
    const { slug, title } = c.req.valid("json");
    if (!(await createPage(slug, title, c.var.staff.user.id))) {
      throw new ApiError(409, "conflict", "Another page already uses this address.", {
        slug: "Another page already uses this address",
      });
    }
    return c.json(toAdminPageJson((await getPageForAdmin(slug))!), 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "get",
    path: "/pages/{slug}",
    tags,
    security,
    summary: "One custom page's settings",
    request: { params: PageSlugParam },
    responses: { 200: json(AdminPageSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const page = await getPageForAdmin(c.req.valid("param").slug);
    if (!page) throw new ApiError(404, "not_found", "Page not found");
    return c.json(toAdminPageJson(page), 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "put",
    path: "/pages/{slug}",
    tags,
    security,
    summary: "Save a page's title, description and menu settings (live immediately)",
    request: { params: PageSlugParam, ...body(pageMetaSchema) },
    responses: { 200: json(AdminPageSchema), ...errors(401, 404, 422) },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    if (slug === HOME_PAGE || !(await updatePageMeta(slug, c.req.valid("json"), c.var.staff.user.id))) {
      throw new ApiError(404, "not_found", "Page not found");
    }
    revalidateWeb(TAGS.site);
    return c.json(toAdminPageJson((await getPageForAdmin(slug))!), 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "delete",
    path: "/pages/{slug}",
    tags,
    security,
    summary:
      "Delete a custom page and its sections (removed from the website immediately). Deleting a page that doesn't exist succeeds.",
    request: { params: PageSlugParam },
    responses: { 200: json(OkSchema), ...errors(401) },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    if (slug !== HOME_PAGE) await deletePage(slug);
    revalidateWeb(TAGS.site);
    return c.json({ ok: true as const }, 200);
  },
);

/* ── Shop settings ─────────────────────────────────────── */

adminContentRoutes.openapi(
  createRoute({
    method: "get",
    path: "/settings",
    tags,
    security,
    summary: "Shop settings",
    responses: { 200: json(ShopSettingsSchema), ...errors(401) },
  }),
  async (c) => c.json(await readShopSettings(), 200),
);

adminContentRoutes.openapi(
  createRoute({
    method: "put",
    path: "/settings",
    tags,
    security,
    summary:
      "Save shop settings (live immediately). The footer is not changed here: it has its own save (PUT /settings/footer).",
    request: body(shopSettingsInputSchema),
    responses: { 200: json(ShopSettingsSchema), ...errors(401, 422) },
  }),
  async (c) => {
    const saved = await saveShopSettings(c.req.valid("json"), c.var.staff.user.id);
    revalidateWeb(TAGS.settings);
    return c.json(saved, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: "put",
    path: "/settings/footer",
    tags,
    security,
    summary: "Save only the website footer (live immediately); every other setting is kept as saved",
    request: body(footerSettingsSchema),
    responses: { 200: json(ShopSettingsSchema), ...errors(401, 409, 422) },
  }),
  async (c) => {
    const saved = await saveFooterSettings(c.req.valid("json"), c.var.staff.user.id);
    revalidateWeb(TAGS.settings);
    return c.json(saved, 200);
  },
);

/* ── Image uploads ─────────────────────────────────────── */

adminContentRoutes.openapi(
  createRoute({
    method: "post",
    path: "/uploads",
    tags,
    security,
    summary: "Get a presigned POST to upload one image straight to object storage",
    request: body(
      z.object({
        folder: z.enum(["products", "site"]),
        contentType: z.string().max(50),
        size: z.int().min(1),
      }),
    ),
    responses: { 200: json(UploadTicketSchema), ...errors(401, 422) },
  }),
  async (c) => {
    const { folder, contentType, size } = c.req.valid("json");
    if (!isAllowedImageType(contentType)) {
      throw new ApiError(422, "validation_failed", "Use a JPG, PNG, WebP or AVIF image.");
    }
    if (size > MAX_IMAGE_BYTES) {
      throw new ApiError(
        422,
        "validation_failed",
        `Images must be under ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
      );
    }
    return c.json(await createImageUpload(folder, contentType), 200);
  },
);
