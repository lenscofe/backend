import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Validates Telegram Mini App `initData` on the server.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 *
 *   secret_key = HMAC_SHA256(key="WebAppData", message=bot_token)
 *   hash       = hex(HMAC_SHA256(key=secret_key, message=data_check_string))
 *
 * where data_check_string is every field except `hash`, sorted by key, joined as "key=value" with "\n".
 * Without this check anyone could impersonate any Telegram user.
 */

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  allows_write_to_pm?: boolean;
}

export interface VerifiedInitData {
  user: TelegramUser;
  authDate: Date;
  queryId?: string;
  startParam?: string;
}

export class InitDataError extends Error {
  constructor(
    message: string,
    readonly code: "missing" | "malformed" | "bad_signature" | "expired" | "no_user",
  ) {
    super(message);
    this.name = "InitDataError";
  }
}

export function verifyInitData(
  raw: string,
  botToken: string,
  options: { maxAgeSeconds?: number; now?: Date } = {},
): VerifiedInitData {
  const { maxAgeSeconds = 24 * 60 * 60, now = new Date() } = options;
  if (!raw) throw new InitDataError("initData is empty", "missing");

  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new InitDataError("hash missing", "malformed");

  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const received = Buffer.from(hash, "hex");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new InitDataError("Signature mismatch", "bad_signature");
  }

  const authDateSeconds = Number(params.get("auth_date"));
  if (!Number.isFinite(authDateSeconds) || authDateSeconds <= 0) {
    throw new InitDataError("auth_date missing", "malformed");
  }
  const ageSeconds = now.getTime() / 1000 - authDateSeconds;
  if (maxAgeSeconds > 0 && ageSeconds > maxAgeSeconds) {
    throw new InitDataError("initData expired", "expired");
  }

  const userRaw = params.get("user");
  if (!userRaw) throw new InitDataError("user missing", "no_user");
  let user: TelegramUser;
  try {
    user = JSON.parse(userRaw) as TelegramUser;
  } catch {
    throw new InitDataError("user is not valid JSON", "malformed");
  }
  if (typeof user.id !== "number") throw new InitDataError("user.id missing", "no_user");

  return {
    user,
    authDate: new Date(authDateSeconds * 1000),
    queryId: params.get("query_id") ?? undefined,
    startParam: params.get("start_param") ?? undefined,
  };
}

/** Builds a correctly signed initData string. Used by tests and the local dev simulator only. */
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
