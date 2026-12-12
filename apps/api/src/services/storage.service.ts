import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

function createS3Client(): S3Client {
  const config: S3ClientConfig = {
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
  };

  // Custom endpoint is used locally for MinIO; omitted for real AWS S3
  if (env.S3_ENDPOINT) {
    config.endpoint = env.S3_ENDPOINT;
  }

  // Only pass explicit static keys when configured (e.g., MinIO).
  // On real AWS, omit them so the AWS SDK automatically uses ~/.aws/credentials locally
  // and IAM Instance/Task Roles in AWS App Runner / ECS (zero hardcoded secrets!).
  if (env.S3_ACCESS_KEY && env.S3_SECRET_KEY) {
    config.credentials = {
      accessKeyId: env.S3_ACCESS_KEY,
      secretAccessKey: env.S3_SECRET_KEY,
    };
  }

  return new S3Client(config);
}

const s3 = createS3Client();

export function buildTenantDocumentKey(
  tenantId: string,
  documentId: string,
  fileName: string,
): string {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return `tenants/${tenantId}/documents/${documentId}/${safeName}`;
}

export async function uploadObject(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
      ServerSideEncryption: env.S3_ENDPOINT ? undefined : 'AES256',
    }),
  );
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const response = await s3.send(
    new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
    }),
  );

  if (!response.Body) {
    throw new Error(`Empty S3 object body for key: ${key}`);
  }

  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteObject(key: string): Promise<void> {
  await s3.send(
    new DeleteObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
    }),
  );
}
