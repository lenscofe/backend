/**
 * Creates the media bucket (if missing) and makes its objects publicly readable,
 * so product and website images can be served directly. Works with any S3-compatible
 * service: the local RustFS container or AletCloud object storage.
 *
 *   npm run storage:setup
 */
import "../src/config/load-dotenv";
import { CreateBucketCommand, HeadBucketCommand, PutBucketPolicyCommand, S3Client } from "@aws-sdk/client-s3";

async function main() {
  const bucket = process.env.S3_BUCKET!;
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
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

  // Public read for objects only (no listing, no writes).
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
}

main().catch((err) => {
  console.error("✗ storage setup failed", err);
  process.exit(1);
});
