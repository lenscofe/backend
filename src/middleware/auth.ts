import { createMiddleware } from "hono/factory";
import { ApiError } from "../lib/errors";
import { auth, type StaffSession } from "../services/auth";

export type StaffEnv = { Variables: { staff: StaffSession } };

/** Rejects requests without a valid staff session. Puts the session on `c.var.staff`. */
export const requireStaff = createMiddleware<StaffEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) throw new ApiError(401, "unauthorized", "Please sign in.");
  c.set("staff", session);
  await next();
});
