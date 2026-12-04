/**
 * AletCloud writes AWS_* variables into an app when a bucket is linked to it
 * (AWS_ENDPOINT_URL, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, S3_BUCKET).
 * Accept those as fallbacks for our S3_* names, so a linked bucket works without
 * copying credentials by hand. Explicit S3_* values always win.
 */
export function applyS3Aliases(e: NodeJS.ProcessEnv = process.env): void {
  e.S3_ENDPOINT ||= e.AWS_ENDPOINT_URL;
  e.S3_REGION ||= e.AWS_REGION;
  e.S3_ACCESS_KEY_ID ||= e.AWS_ACCESS_KEY_ID;
  e.S3_SECRET_ACCESS_KEY ||= e.AWS_SECRET_ACCESS_KEY;
  // Path-style public URL (https://endpoint/bucket) unless set explicitly.
  if (!e.S3_PUBLIC_URL && e.S3_ENDPOINT && e.S3_BUCKET) {
    e.S3_PUBLIC_URL = `${e.S3_ENDPOINT.replace(/\/+$/, "")}/${e.S3_BUCKET}`;
  }
}
