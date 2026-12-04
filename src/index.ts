import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { sql } from "./db";
import { env } from "./env";
import { drainBackground } from "./lib/background";
import { log } from "./lib/logger";

const app = createApp();

const server = serve({ fetch: app.fetch, port: env.PORT, hostname: "0.0.0.0" }, (info) => {
  log.info(`LENS API listening on :${info.port}`, { env: env.NODE_ENV, docs: `${env.PUBLIC_API_URL}/docs` });
});

/**
 * Graceful shutdown (docker stop sends SIGTERM): stop accepting connections, let in-flight
 * requests and background notifications finish, then close the database pool.
 */
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info(`${signal} received, shutting down`);
  const force = setTimeout(() => process.exit(1), 25_000);
  force.unref();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await drainBackground(10_000);
  await sql.end({ timeout: 5 });
  log.info("shutdown complete");
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", (err) => log.error("unhandled rejection", { err }));
