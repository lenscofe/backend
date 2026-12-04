/**
 * Creates the media bucket (if missing), makes its objects publicly readable so
 * product and website images can be served directly, and allows the admin app
 * (ADMIN_URL) to upload straight from the browser (CORS). Works with any
 * S3-compatible service: the local RustFS container or AletCloud object storage.
 *
 *   npm run storage:setup
 */
import "../src/config/load-dotenv";
import { applyS3Aliases } from "../src/config/s3-aliases";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  S3Client,
} from "@aws-sdk/client-s3";

async function main() {
  applyS3Aliases();
  const bucket = process.env.S3_BUCKET!;
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    },
  });

  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`• bucket ${bucket} exists`);
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`✓ created bucket ${bucket}`);
  }

  // Public read for objects only (no listing, no writes). Some providers only offer this as a
  // switch in their console and refuse bucket policies from a key scoped to one bucket.
  try {
    await s3.send(
      new PutBucketPolicyCommand({
        Bucket: bucket,
        Policy: JSON.stringify({
          Version: "2012-10-17",
          Statement: [
            {
              Effect: "Allow",
              Principal: "*",
              Action: ["s3:GetObject"],
              Resource: [`arn:aws:s3:::${bucket}/*`],
            },
          ],
        }),
      }),
    );
    console.log("✓ public-read policy applied");
  } catch (err) {
    console.warn("! could not apply the public-read policy; turn on public read in the storage console", err);
  }

  // Browser uploads from the admin: presigned POST, then the preview is read back.
  const adminOrigin = process.env.ADMIN_URL?.replace(/\/+$/, "");
  if (!adminOrigin) {
    console.warn("! ADMIN_URL is not set: skipped the CORS rule, so admin uploads will fail in the browser");
    return;
  }
  try {
    await s3.send(
      new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: [adminOrigin],
              AllowedMethods: ["POST", "GET"],
              AllowedHeaders: ["*"],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    );
    console.log(`✓ CORS rule applied (uploads allowed from ${adminOrigin})`);
  } catch (err) {
    // Some providers manage CORS only in their console.
    console.warn(`! could not apply the CORS rule; set it in the storage console instead`, err);
  }
}

main().catch((err) => {
  console.error("✗ storage setup failed", err);
  process.exit(1);
});
