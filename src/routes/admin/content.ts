import { createRoute, z } from "@hono/zod-openapi";
import { ZodError } from "zod";
import { SECTION_META, SECTION_TYPES, sectionSummary, type SectionContent } from "../../lib/content/sections";
import { shopSettingsSchema } from "../../lib/content/settings";
import { ApiError } from "../../lib/errors";
import { fieldErrors } from "../../lib/validation";
import type { StaffEnv } from "../../middleware/auth";
import { body, errors, json, router } from "../../openapi/route";
import {
  DraftSectionSchema,
  IdParam,
  OkSchema,
  SectionDetailSchema,
  SectionTypeInfoSchema,
  SectionTypeSchema,
  ShopSettingsSchema,
  UploadTicketSchema,
} from "../../openapi/schemas";
import {
  addSection,
  deleteSection,
  discardDrafts,
  getDraftSection,
  listDraftSections,
  moveSection,
  pendingChangeCount,
  publishPage,
  saveShopSettings,
  setSectionVisibility,
  updateSectionDraft,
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
    summary: "Draft sections of the homepage in order, and the number of unpublished changes",
    responses: {
      200: json(z.object({ sections: z.array(DraftSectionSchema), pendingChanges: z.int() })),
      ...errors(401),
    },
  }),
  async (c) => {
    const [sections, pendingChanges] = await Promise.all([listDraftSections(), pendingChangeCount()]);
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
    summary: "Add a section (as a draft, at the end, with default content)",
    request: body(z.object({ type: SectionTypeSchema })),
    responses: { 200: json(z.object({ id: z.uuid() })), ...errors(401, 422) },
  }),
  async (c) => c.json({ id: await addSection(c.req.valid("json").type, c.var.staff.user.id) }, 200),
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
    return c.json(
      {
        ...s,
        content: s.content as Record<string, unknown>,
        previews: mediaPreviews(s.content as SectionContent),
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
    summary: "Publish every draft change of the homepage at once",
    responses: { 200: json(OkSchema), ...errors(401) },
  }),
  async (c) => {
    await publishPage(c.var.staff.user.id);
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
    summary: "Throw away unpublished changes and restore the live version",
    responses: { 200: json(OkSchema), ...errors(401) },
  }),
  async (c) => {
    await discardDrafts();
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
    summary: "Save shop settings (live immediately)",
    request: body(shopSettingsSchema),
    responses: { 200: json(ShopSettingsSchema), ...errors(401, 422) },
  }),
  async (c) => {
    const saved = await saveShopSettings(c.req.valid("json"), c.var.staff.user.id);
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
