import { describe, expect, it } from "vitest";
import { applyS3Aliases } from "../config/s3-aliases";
import { clientIp, rateLimit } from "./rate-limit";

const h = (xff?: string) => new Headers(xff ? { "x-forwarded-for": xff } : {});

describe("clientIp", () => {
  it("takes the address our proxy appended, not one the client sent", () => {
    expect(clientIp(h("6.6.6.6, 203.0.113.9"), 1)).toBe("203.0.113.9");
    expect(clientIp(h("203.0.113.9"), 1)).toBe("203.0.113.9");
  });
  it("walks further left for each extra trusted hop", () => {
    expect(clientIp(h("6.6.6.6, 203.0.113.9, 10.0.0.2"), 2)).toBe("203.0.113.9");
  });
  it("ignores X-Forwarded-For when no proxy is trusted", () => {
    expect(clientIp(h("6.6.6.6"), 0)).toBe("unknown");
    expect(clientIp(h(), 1)).toBe("unknown");
  });
});

describe("rateLimit", () => {
  it("blocks after the limit within the window", () => {
    const key = `t:${Math.random()}`;
    const opts = { limit: 2, windowMs: 60_000 };
    expect(rateLimit(key, opts).ok).toBe(true);
    expect(rateLimit(key, opts).ok).toBe(true);
    expect(rateLimit(key, opts).ok).toBe(false);
  });
});

describe("applyS3Aliases", () => {
  it("fills S3_* from AletCloud's AWS_* names and derives the public URL", () => {
    const e: NodeJS.ProcessEnv = {
      AWS_ENDPOINT_URL: "https://s3.aletcloud.com/",
      AWS_REGION: "et-addis-1",
      AWS_ACCESS_KEY_ID: "id",
      AWS_SECRET_ACCESS_KEY: "secret",
      S3_BUCKET: "t01-lens-media",
    };
    applyS3Aliases(e);
    expect(e).toMatchObject({
      S3_ENDPOINT: "https://s3.aletcloud.com/",
      S3_REGION: "et-addis-1",
      S3_ACCESS_KEY_ID: "id",
      S3_SECRET_ACCESS_KEY: "secret",
      S3_PUBLIC_URL: "https://s3.aletcloud.com/t01-lens-media",
    });
  });
  it("handles the variables AletCloud's bucket link actually sends", () => {
    const e: NodeJS.ProcessEnv = {
      AWS_ENDPOINT_URL_S3: "https://s3.aletcloud.com",
      AWS_ACCESS_KEY_ID: "id",
      AWS_SECRET_ACCESS_KEY: "secret",
      S3_BUCKET: "t1730-lens-media",
    };
    applyS3Aliases(e);
    expect(e).toMatchObject({
      S3_ENDPOINT: "https://s3.aletcloud.com",
      S3_REGION: "et-addis-1",
      S3_PUBLIC_URL: "https://s3.aletcloud.com/t1730-lens-media",
    });
  });
  it("keeps explicit S3_* values", () => {
    const e: NodeJS.ProcessEnv = {
      S3_ENDPOINT: "http://x",
      AWS_ENDPOINT_URL: "http://y",
      S3_PUBLIC_URL: "https://cdn",
    };
    applyS3Aliases(e);
    expect(e.S3_ENDPOINT).toBe("http://x");
    expect(e.S3_PUBLIC_URL).toBe("https://cdn");
  });
});
