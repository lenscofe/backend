import type { OpenAPIHono } from "@hono/zod-openapi";
import { env } from "../env";

type JsonSchema = { [k: string]: unknown; properties?: Record<string, JsonSchema>; required?: string[] };

/**
 * Zod fields with `.default()` are optional on input but always present in what the API returns
 * and in what the admin sends back. Marking them required gives frontends exact types
 * (`settings.address: string`, not `string | undefined`).
 */
function markDefaultsRequired(node: unknown): void {
  if (Array.isArray(node)) return node.forEach(markDefaultsRequired);
  if (!node || typeof node !== "object") return;
  const schema = node as JsonSchema;
  if (schema.properties) {
    const withDefault = Object.entries(schema.properties)
      .filter(([, p]) => p && typeof p === "object" && "default" in p)
      .map(([k]) => k);
    if (withDefault.length) schema.required = [...new Set([...(schema.required ?? []), ...withDefault])];
  }
  Object.values(schema).forEach(markDefaultsRequired);
}

export function buildOpenApiDocument(app: OpenAPIHono) {
  const doc = app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: "LENS API",
      version: "1.0.0",
      description:
        "Catalogue, orders, staff admin and website content for LENS Coffee. Money is integer santim (1 ETB = 100).",
    },
    servers: [{ url: env.PUBLIC_API_URL }],
  });
  markDefaultsRequired(doc);
  return doc;
}
