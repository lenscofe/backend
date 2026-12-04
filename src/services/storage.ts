import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { env } from "../env";

/**
 * S3-compatible object storage (AletCloud in production, a local S3 server in development).
 * Browsers upload directly to storage with a short-lived presigned POST, so large images
 * never pass through the app server. The POST policy enforces file type and size.
 */
const s3 = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
});

export const ALLOWED_IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
} as const;
export type AllowedImageType = keyof typeof ALLOWED_IMAGE_TYPES;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export function isAllowedImageType(type: string): type is AllowedImageType {
  return type in ALLOWED_IMAGE_TYPES;
}

export async function createImageUpload(folder: "products" | "site", contentType: AllowedImageType) {
  const now = new Date();
  const key = `${folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ALLOWED_IMAGE_TYPES[contentType]}`;
  const { url, fields } = await createPresignedPost(s3, {
    Bucket: env.S3_BUCKET,
    Key: key,
    Conditions: [
      ["content-length-range", 1, MAX_IMAGE_BYTES],
      ["eq", "$Content-Type", contentType],
    ],
    Fields: { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" },
    Expires: 300,
  });
  return { url, fields, key, publicUrl: mediaUrl(key) as string };
}

export async function deleteObject(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
}

/** Public URL for a stored object key. Accepts absolute URLs unchanged (e.g. external images). */
export function mediaUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  if (/^https?:\/\//.test(key) || key.startsWith("/")) return key;
  return `${env.S3_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
}
