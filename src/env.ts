import "./config/load-dotenv";
import { z } from "zod";
import { applyS3Aliases } from "./config/s3-aliases";

/**
 * Environment, validated once at startup. A missing or malformed variable stops the process
 * with a readable message instead of failing later in a confusing way.
 */
const bool = (fallback: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(fallback)
    .transform((v) => v === "true");

const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const origin = z.url().transform((v) => v.replace(/\/$/, ""));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  /** Public URL of this API, e.g. https://api.lenscoffee.et (auth callbacks, docs). */
  PUBLIC_API_URL: origin,
  /** Public URLs of the three frontends. Also the CORS allow-list. */
  WEB_URL: origin,
  ADMIN_URL: origin,
  MINIAPP_URL: origin,

  DATABASE_URL: z.url(),
  DATABASE_PREPARED_STATEMENTS: bool("true"),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_SSL: z.enum(["disable", "require", "prefer"]).default("disable"),

  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: bool("true"),
  S3_PUBLIC_URL: origin,

  /**
   * Reverse proxies in front of the API that append to X-Forwarded-For (AletCloud's router,
   * or Caddy on a VPS). The client IP is read that many entries from the right, so a client
   * can't dodge rate limits by sending its own X-Forwarded-For. 0 = ignore X-Forwarded-For.
   */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),

  /** Where to tell the website to refresh its cache, e.g. http://web:3000/api/revalidate. */
  WEB_REVALIDATE_URL: z.url().optional(),
  REVALIDATE_SECRET: z.string().min(24, "must be at least 24 characters"),

  TELEGRAM_BOT_TOKEN: optional,
  TELEGRAM_WEBHOOK_SECRET: optional,
  TELEGRAM_STAFF_CHAT_ID: optional,
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  applyS3Aliases();
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`);
    console.error(`Invalid environment variables:\n${issues.join("\n")}`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = load();
export const isProd = env.NODE_ENV === "production";
/**
 * A token starting with "0:" is an offline placeholder for local development: Mini App sessions
 * can be signed and verified with it, but nothing is ever sent to Telegram.
 */
export const telegramOnline = Boolean(env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_BOT_TOKEN.startsWith("0:"));
