/**
 * Writes the OpenAPI document to openapi.json (committed), so frontend repos can generate
 * types without a running API:  npm run openapi
 */
import { writeFileSync } from "node:fs";

process.env.NODE_ENV ??= "development";
const { createApp } = await import("../src/app");
const res = await createApp().request("/openapi.json");
if (!res.ok) throw new Error(`openapi.json returned ${res.status}`);
const doc = (await res.json()) as { paths: Record<string, unknown>; servers?: unknown };
// The server URL depends on the environment; leave it out so the committed file is the
// same on every machine and in CI. Each frontend sets its own API base URL.
delete doc.servers;
writeFileSync("openapi.json", JSON.stringify(doc, null, 2) + "\n");
console.log(`✓ openapi.json written (${Object.keys(doc.paths).length} paths)`);
process.exit(0);
