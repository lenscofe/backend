import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db";
import * as schema from "../db/schema";
import { env, isProd } from "../env";

/**
 * Staff authentication (Better Auth, mounted at /api/auth/*).
 *
 * Public sign-up is disabled: accounts are created with `npm run staff`, so nobody on the
 * internet can register as staff. The admin app (admin.lenscoffee.et) calls this API with
 * `credentials: "include"`. Admin and API share the registrable domain, so the session cookie
 * is same-site and SameSite=Lax is enough.
 */
export const auth = betterAuth({
  appName: "LENS Admin",
  baseURL: env.PUBLIC_API_URL,
  basePath: "/api/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.ADMIN_URL],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 10,
  },
  user: {
    additionalFields: {
      role: { type: "string", required: false, defaultValue: "staff", input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14, // 14 days
    updateAge: 60 * 60 * 24, // refreshed daily while in use
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: { "/sign-in/email": { window: 60, max: 5 } },
  },
  advanced: {
    useSecureCookies: isProd,
    defaultCookieAttributes: { sameSite: "lax", httpOnly: true, secure: isProd },
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
  },
});

export type StaffSession = typeof auth.$Infer.Session;
