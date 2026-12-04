import { describe, expect, it } from "vitest";
import { InitDataError, signInitData, verifyInitData } from "./init-data";

const TOKEN = "123456:TEST-bot-token";
const now = new Date("2026-12-04T10:00:00Z");
const authDate = String(Math.floor(now.getTime() / 1000) - 60);
const user = JSON.stringify({ id: 42, first_name: "Abebe", username: "abebe" });

describe("verifyInitData", () => {
  it("accepts correctly signed data and returns the user", () => {
    const raw = signInitData({ auth_date: authDate, query_id: "AAE", user }, TOKEN);
    const result = verifyInitData(raw, TOKEN, { now });
    expect(result.user.id).toBe(42);
    expect(result.user.username).toBe("abebe");
    expect(result.queryId).toBe("AAE");
  });

  it("rejects data signed with another bot token", () => {
    const raw = signInitData({ auth_date: authDate, user }, "999:other");
    expect(() => verifyInitData(raw, TOKEN, { now })).toThrowError(InitDataError);
  });

  it("rejects tampered fields", () => {
    const raw = signInitData({ auth_date: authDate, user }, TOKEN);
    const tampered = raw.replace("Abebe", "Mallory");
    expect(() => verifyInitData(tampered, TOKEN, { now })).toThrow(/Signature/);
  });

  it("rejects expired data", () => {
    const old = String(Math.floor(now.getTime() / 1000) - 2 * 24 * 3600);
    const raw = signInitData({ auth_date: old, user }, TOKEN);
    expect(() => verifyInitData(raw, TOKEN, { now })).toThrow(/expired/);
  });

  it("rejects missing hash and empty input", () => {
    expect(() => verifyInitData("", TOKEN)).toThrow(InitDataError);
    expect(() => verifyInitData(`auth_date=${authDate}&user=${user}`, TOKEN)).toThrow(/hash/);
  });
});
