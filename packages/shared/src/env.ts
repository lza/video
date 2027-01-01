import process from "node:process";
import { z } from "zod";

const booleanFromEnvironment = z.preprocess(
  (value: unknown) => {
    if (value === undefined) {
      return false;
    }
    if (value === "true") {
      return true;
    }
    if (value === "false") {
      return false;
    }
    return value;
  },
  z.boolean(),
);

const bucketNameSchema = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/);

const postgresUrlSchema = z.url().refine((value) => {
  const protocol = new URL(value).protocol;
  return protocol === "postgres:" || protocol === "postgresql:";
}, "Expected PostgreSQL connection URL");

const masterKeySchema = z.string().regex(/^[a-fA-F0-9]{64}$/);

function hasHighEntropyCharacters(value: string): boolean {
  return new Set(value.toLowerCase()).size >= 12;
}

const environmentSchemaBase = z.object({
  APP_ENV: z.enum(["development", "staging", "production"]),
  DATABASE_POOL_URL: postgresUrlSchema,
  DATABASE_READ_POOL_URL: postgresUrlSchema.optional(),
  S3_REGION: z.string().min(1).regex(/^[a-z0-9-]+$/),
  S3_ENDPOINT: z.url().optional(),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  PRIVATE_REVIEW_BUCKET: bucketNameSchema,
  PUBLIC_CDN_BUCKET: bucketNameSchema,
  BACKUP_PRIVATE_BUCKET: bucketNameSchema.optional(),
  STORAGE_FAILOVER_MODE: booleanFromEnvironment,
  PUBLIC_CDN_DOMAIN: z.url(),
  PRIVATE_CDN_DOMAIN: z.url(),
  MASTER_KEY_CURRENT_VERSION: z.enum(["v1", "v2", "v3"]),
  MASTER_KEY_V1: masterKeySchema,
  MASTER_KEY_V2: masterKeySchema.optional(),
  MASTER_KEY_V3: masterKeySchema.optional(),
  WORKER_WEBHOOK_SECRET: z
    .string()
    .min(32)
    .refine(
      (value) =>
        !/(replace[-_ ]?me|change[-_ ]?me|your[-_ ]|example|placeholder)/i.test(
          value,
        ),
      "Worker webhook secret must not be a placeholder",
    ),
  READ_ONLY_MODE: booleanFromEnvironment,
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
  OPS_WEBHOOK_URL: z.url().optional(),
  NEXT_PUBLIC_BUILD_SHA: z.string().regex(/^[a-fA-F0-9]{7,40}$/).optional(),
});

export const environmentSchema = environmentSchemaBase.superRefine(
  (environment, context) => {
    if (environment.APP_ENV !== "development") {
      const masterKeys = [
        ["MASTER_KEY_V1", environment.MASTER_KEY_V1],
        ["MASTER_KEY_V2", environment.MASTER_KEY_V2],
        ["MASTER_KEY_V3", environment.MASTER_KEY_V3],
      ] as const;
      for (const [field, key] of masterKeys) {
        if (key && !hasHighEntropyCharacters(key)) {
          context.addIssue({
            code: "custom",
            path: [field],
            message: "Non-development master keys must have high entropy",
          });
        }
      }
      if (!hasHighEntropyCharacters(environment.WORKER_WEBHOOK_SECRET)) {
        context.addIssue({
          code: "custom",
          path: ["WORKER_WEBHOOK_SECRET"],
          message: "Non-development webhook secret must have high entropy",
        });
      }
    }

    const privateBucket = environment.PRIVATE_REVIEW_BUCKET;
    const publicBucket = environment.PUBLIC_CDN_BUCKET;
    const backupBucket = environment.BACKUP_PRIVATE_BUCKET;

    if (privateBucket === publicBucket) {
      context.addIssue({
        code: "custom",
        path: ["PUBLIC_CDN_BUCKET"],
        message: "Public and private buckets must be different",
      });
    }

    if (backupBucket && [privateBucket, publicBucket].includes(backupBucket)) {
      context.addIssue({
        code: "custom",
        path: ["BACKUP_PRIVATE_BUCKET"],
        message: "Backup bucket must be distinct from primary buckets",
      });
    }

    if (environment.STORAGE_FAILOVER_MODE && !backupBucket) {
      context.addIssue({
        code: "custom",
        path: ["BACKUP_PRIVATE_BUCKET"],
        message: "Backup bucket is required when failover mode is enabled",
      });
    }

    if (
      environment.MASTER_KEY_CURRENT_VERSION === "v2" &&
      !environment.MASTER_KEY_V2
    ) {
      context.addIssue({
        code: "custom",
        path: ["MASTER_KEY_V2"],
        message: "V2 master key is required when it is the current version",
      });
    }
    if (
      environment.MASTER_KEY_CURRENT_VERSION === "v3" &&
      !environment.MASTER_KEY_V3
    ) {
      context.addIssue({
        code: "custom",
        path: ["MASTER_KEY_V3"],
        message: "V3 master key is required when it is the current version",
      });
    }

    if (
      environment.MASTER_KEY_V2 &&
      environment.MASTER_KEY_V1.toLowerCase() ===
        environment.MASTER_KEY_V2.toLowerCase()
    ) {
      context.addIssue({
        code: "custom",
        path: ["MASTER_KEY_V2"],
        message: "Master key versions must be different",
      });
    }
    if (
      environment.MASTER_KEY_V3 &&
      (environment.MASTER_KEY_V1.toLowerCase() ===
        environment.MASTER_KEY_V3.toLowerCase() ||
        (environment.MASTER_KEY_V2 !== undefined &&
          environment.MASTER_KEY_V2.toLowerCase() ===
            environment.MASTER_KEY_V3.toLowerCase()))
    ) {
      context.addIssue({
        code: "custom",
        path: ["MASTER_KEY_V3"],
        message: "Master key versions must be different",
      });
    }

    if (environment.APP_ENV === "production") {
      const productionBuckets: ReadonlyArray<readonly [string, string]> = [
        ["PRIVATE_REVIEW_BUCKET", privateBucket],
        ["PUBLIC_CDN_BUCKET", publicBucket],
        ...(backupBucket
          ? ([["BACKUP_PRIVATE_BUCKET", backupBucket]] as const)
          : []),
      ];
      for (const [field, bucket] of productionBuckets) {
        if (!bucket.includes("-prod")) {
          context.addIssue({
            code: "custom",
            path: [field],
            message: "Production bucket names must contain -prod",
          });
        }
      }

      const productionUrls = [
        ["S3_ENDPOINT", environment.S3_ENDPOINT],
        ["PUBLIC_CDN_DOMAIN", environment.PUBLIC_CDN_DOMAIN],
        ["PRIVATE_CDN_DOMAIN", environment.PRIVATE_CDN_DOMAIN],
      ] as const;
      for (const [field, value] of productionUrls) {
        if (!value) {
          continue;
        }
        const url = new URL(value);
        if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
          context.addIssue({
            code: "custom",
            path: [field],
            message: "Production endpoints must not use localhost",
          });
        }
      }

      if (
        environment.S3_ENDPOINT &&
        new URL(environment.S3_ENDPOINT).protocol !== "https:"
      ) {
        context.addIssue({
          code: "custom",
          path: ["S3_ENDPOINT"],
          message: "Production S3 endpoint must use HTTPS",
        });
      }
    } else {
      const nonProductionBuckets: ReadonlyArray<readonly [string, string]> = [
        ["PRIVATE_REVIEW_BUCKET", privateBucket],
        ["PUBLIC_CDN_BUCKET", publicBucket],
        ...(backupBucket
          ? ([["BACKUP_PRIVATE_BUCKET", backupBucket]] as const)
          : []),
      ];
      for (const [field, bucket] of nonProductionBuckets) {
        if (bucket.includes("-prod")) {
          context.addIssue({
            code: "custom",
            path: [field],
            message: "Non-production environments must not use production buckets",
          });
        }
      }
    }

    if (
      environment.S3_ENDPOINT &&
      new URL(environment.S3_ENDPOINT).protocol === "http:" &&
      environment.APP_ENV !== "development"
    ) {
      context.addIssue({
        code: "custom",
        path: ["S3_ENDPOINT"],
        message: "HTTP S3 endpoints are allowed only in development",
      });
    }

    for (const [field, value] of [
      ["PUBLIC_CDN_DOMAIN", environment.PUBLIC_CDN_DOMAIN],
      ["PRIVATE_CDN_DOMAIN", environment.PRIVATE_CDN_DOMAIN],
    ] as const) {
      const url = new URL(value);
      const localDevelopment =
        environment.APP_ENV === "development" &&
        (url.hostname === "localhost" || url.hostname === "127.0.0.1");
      if (url.protocol !== "https:" && !localDevelopment) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: "CDN domains must use HTTPS outside local development",
        });
      }
    }

    if (
      environment.OPS_WEBHOOK_URL &&
      new URL(environment.OPS_WEBHOOK_URL).protocol !== "https:"
    ) {
      context.addIssue({
        code: "custom",
        path: ["OPS_WEBHOOK_URL"],
        message: "Operations webhook must use HTTPS",
      });
    }
  },
);

export type AppEnvironment = z.infer<typeof environmentSchema>;

export function parseEnvironment(
  source: Readonly<Record<string, string | undefined>>,
): AppEnvironment {
  return environmentSchema.parse(source);
}

export function getEnvironment(): AppEnvironment {
  return parseEnvironment(process.env);
}
