import { createRoute } from "@hono/zod-openapi";
import { requireStaff, type StaffEnv } from "../../middleware/auth";
import { errors, json, router } from "../../openapi/route";
import { StaffUserSchema } from "../../openapi/schemas";
import { adminCatalogRoutes } from "./catalog";
import { adminContentRoutes } from "./content";
import { adminOrderRoutes } from "./orders";

/** Everything under /v1/admin requires a staff session cookie (see /api/auth/*). */
export const adminRoutes = router<StaffEnv>();

adminRoutes.use("*", requireStaff);

adminRoutes.openapi(
  createRoute({
    method: "get",
    path: "/me",
    tags: ["Admin · Session"],
    security: [{ StaffSession: [] }],
    summary: "The signed-in staff member",
    responses: { 200: json(StaffUserSchema), ...errors(401) },
  }),
  (c) => {
    const u = c.var.staff.user;
    return c.json(
      { id: u.id, name: u.name, email: u.email, role: u.role === "owner" ? "owner" : "staff" } as const,
      200,
    );
  },
);

adminRoutes.route("/", adminOrderRoutes);
adminRoutes.route("/", adminCatalogRoutes);
adminRoutes.route("/", adminContentRoutes);
