import { swaggerUI } from "@hono/swagger-ui";
import { OpenAPIHono } from "@hono/zod-openapi";
import { sql as dsql } from "drizzle-orm";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { db } from "./db";
import { env, isProd } from "./env";
import { ApiError, errorBody } from "./lib/errors";
import { buildOpenApiDocument } from "./openapi/document";
import { log } from "./lib/logger";
import { adminRoutes } from "./routes/admin";
import { publicRoutes } from "./routes/public";
import { miniAppRoutes, telegramWebhook } from "./routes/telegram";
import { auth } from "./services/auth";

/**
 * The LENS API.
 *
 *   /health               liveness + database check
 *   /api/auth/*           staff sign-in (Better Auth)
 *   /v1/...               public endpoints (website + Mini App reads, checkout, bulk)
 *   /v1/tg/...            Mini App endpoints (Telegram initData auth)
 *   /v1/admin/...         admin endpoints (staff session)
 *   /telegram/webhook     Telegram bot updates
 *   /openapi.json, /docs  API contract and explorer
 */
export function createApp() {
  const app = new OpenAPIHono();

  app.use("*", requestId());
  app.use("*", async (c, next) => {
    const start = performance.now();
    await next();
    const path = c.req.path;
    if (path === "/health") return;
    log.info("request", {
      id: c.get("requestId"),
      method: c.req.method,
      path,
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  });
  app.use("*", secureHeaders({ crossOriginResourcePolicy: "same-site", xFrameOptions: "DENY" }));
  app.use(
    "*",
    bodyLimit({
      maxSize: 256 * 1024,
      onError: (c) => c.json(errorBody("bad_request", "Request too large"), 413),
    }),
  );

  // Browsers on the three frontends may call the API. Only the admin sends cookies.
  app.use(
    "*",
    cors({
      origin: [env.WEB_URL, env.ADMIN_URL, env.MINIAPP_URL],
      credentials: true,
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      maxAge: 600,
    }),
  );

  app.get("/health", async (c) => {
    try {
      await db.execute(dsql`select 1`);
      return c.json({ status: "ok", time: new Date().toISOString() });
    } catch {
      return c.json({ status: "degraded", database: "unreachable" }, 503);
    }
  });

  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  app.route("/v1", publicRoutes);
  app.route("/v1/tg", miniAppRoutes);
  app.route("/v1/admin", adminRoutes);
  app.route("/telegram", telegramWebhook);

  app.openAPIRegistry.registerComponent("securitySchemes", "StaffSession", {
    type: "apiKey",
    in: "cookie",
    name: isProd ? "__Secure-better-auth.session_token" : "better-auth.session_token",
    description: "Set by POST /api/auth/sign-in/email. Send requests with credentials: 'include'.",
  });
  app.openAPIRegistry.registerComponent("securitySchemes", "TelegramInitData", {
    type: "apiKey",
    in: "header",
    name: "Authorization",
    description: "`tma <initData>` from the Telegram Mini App SDK.",
  });
  let openApiDoc: ReturnType<typeof buildOpenApiDocument> | null = null;
  app.get("/openapi.json", (c) => c.json((openApiDoc ??= buildOpenApiDocument(app))));
  app.get("/docs", swaggerUI({ url: "/openapi.json" }));

  app.notFound((c) => c.json(errorBody("not_found", "Not found"), 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(errorBody(err.code, err.message, err.fields), err.status);
    }
    if (err instanceof HTTPException) {
      return c.json(errorBody("bad_request", err.message || "Bad request"), err.status);
    }
    log.error("unhandled error", { id: c.get("requestId"), method: c.req.method, path: c.req.path, err });
    return c.json(errorBody("internal", "Something went wrong on our side. Please try again."), 500);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
