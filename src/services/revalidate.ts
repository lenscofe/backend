import { env } from "../env";
import { runInBackground } from "../lib/background";
import { log } from "../lib/logger";

/**
 * The website (Next.js) caches the catalogue, homepage and settings. When data changes here,
 * we tell it which cache tags to refresh. Best effort with retries: if the website is down,
 * its caches still expire on their own (catalogue hourly, content daily).
 */
export const TAGS = {
  catalog: "catalog",
  site: "site-content",
  settings: "shop-settings",
} as const;
export type CacheTag = (typeof TAGS)[keyof typeof TAGS];

export function revalidateWeb(...tags: CacheTag[]): void {
  const url = env.WEB_REVALIDATE_URL ?? `${env.WEB_URL}/api/revalidate`;
  runInBackground(`revalidate ${tags.join(",")}`, async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${env.REVALIDATE_SECRET}` },
          body: JSON.stringify({ tags }),
          signal: AbortSignal.timeout(5_000),
        });
        if (res.ok) return;
        log.warn("website revalidate rejected", { status: res.status, tags });
        if (res.status < 500) return; // misconfiguration: retrying won't help
      } catch (err) {
        if (attempt === 3) log.warn("website revalidate failed", { tags, err });
      }
      await new Promise((r) => setTimeout(r, attempt * 1_000));
    }
  });
}
