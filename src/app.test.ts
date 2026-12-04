import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { signInitData } from "./lib/telegram/init-data";

/** HTTP-layer tests: guards, validation and error shapes. None of these reach the database. */
const app = createApp();

describe("API surface", () => {
  it("returns JSON 404 for unknown routes", async () => {
    const res = await app.request("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found" } });
  });

  it("publishes an OpenAPI document with the main routes", async () => {
    const doc = (await (await app.request("/openapi.json")).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(["/v1/catalog", "/v1/orders", "/v1/tg/orders", "/v1/admin/orders/{id}/status"]),
    );
  });

  it("rejects invalid checkout bodies with field errors", async () => {
    const res = await app.request("/v1/orders", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({ name: "A", phone: "123" }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string; fields: Record<string, string> } };
    expect(body.error.code).toBe("validation_failed");
    expect(Object.keys(body.error.fields)).toEqual(expect.arrayContaining(["name", "phone", "items"]));
  });

  it("only allows the configured frontends via CORS", async () => {
    const preflight = (origin: string) =>
      app.request("/v1/orders", {
        method: "OPTIONS",
        headers: { origin, "access-control-request-method": "POST" },
      });
    expect((await preflight("http://localhost:3000")).headers.get("access-control-allow-origin")).toBe(
      "http://localhost:3000",
    );
    expect((await preflight("https://evil.example")).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("sets security headers", async () => {
    const res = await app.request("/nope");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });
});

describe("admin guard", () => {
  it.each(["/v1/admin/me", "/v1/admin/orders", "/v1/admin/products", "/v1/admin/settings"])(
    "%s requires a staff session",
    async (path) => {
      const res = await app.request(path);
      expect(res.status).toBe(401);
    },
  );
});

describe("Mini App guard", () => {
  it("requires Telegram initData", async () => {
    const res = await app.request("/v1/tg/orders");
    expect(res.status).toBe(401);
  });

  it("rejects initData signed with another bot's token", async () => {
    const forged = signInitData(
      { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 1, first_name: "X" }) },
      "999:someone-elses-token",
    );
    const res = await app.request("/v1/tg/orders", { headers: { authorization: `tma ${forged}` } });
    expect(res.status).toBe(401);
  });
});
