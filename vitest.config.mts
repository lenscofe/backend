import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // Tests import the app, which validates env at load time: give it safe dummy values.
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-xx",
      PUBLIC_API_URL: "http://localhost:4000",
      WEB_URL: "http://localhost:3000",
      ADMIN_URL: "http://localhost:5174",
      MINIAPP_URL: "http://localhost:5173",
      S3_ENDPOINT: "http://localhost:9010",
      S3_BUCKET: "test",
      S3_ACCESS_KEY_ID: "test",
      S3_SECRET_ACCESS_KEY: "test",
      S3_PUBLIC_URL: "http://localhost:9010/test",
      REVALIDATE_SECRET: "test-revalidate-secret-xxxxxxxx",
      TELEGRAM_BOT_TOKEN: "0:test-token",
    },
  },
});
