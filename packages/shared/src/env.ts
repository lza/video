import { z } from "zod";

const booleanFromEnvironment = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const bucketNameSchema = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/);

const httpsUrlSchema = z.url().refine((value) => value.startsWith("https://"), {
  message: "URL must use HTTPS",
});

const masterKeySchema = z
  .string()
  .regex(/^[a-fA-F0-9]{64}$/, "Master keys must be 32-byte hexadecimal values")
  .transform((value) => value.toLowerCase());

export const environmentSchema = z
  .object({
    APP_ENV: z.enum(["development", "staging", "production"]),
    DATABASE_POOL_URL: z
      .url()
      .refine(
        (value) =>
          value.startsWith("postgres://") || value.startsWith("postgresql://"),
        "DATABASE_POOL_URL must use PostgreSQL",
      ),
    DATABASE_READ_POOL_URL: z
      .url()
      .refine(
        (value) =>
          value.startsWith("postgres://") || value.startsWith("postgresql://"),
        "DATABASE_READ_POOL_URL must use PostgreSQL",
      )
      .optional(),
    S3_REGION: z.string().min(1),
    S3_ENDPOINT: z
      .url()
      .refine((value) => {
        if (value.startsWith("https://")) return true;
        if (!value.startsWith("http://")) return false;
        return ["localhost", "127.0.0.1", "[::1]"].includes(
          new URL(value).hostname,
        );
      }, "S3_ENDPOINT must use HTTPS except for local development endpoints")
      .optional(),
    S3_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
    PRIVATE_REVIEW_BUCKET: bucketNameSchema,
    PUBLIC_CDN_BUCKET: bucketNameSchema,
    BACKUP_PRIVATE_BUCKET: bucketNameSchema.optional(),
    STORAGE_FAILOVER_MODE: booleanFromEnvironment,
    PUBLIC_CDN_DOMAIN: httpsUrlSchema,
    PRIVATE_CDN_DOMAIN: httpsUrlSchema,
    MASTER_KEY_CURRENT_VERSION: z.string().regex(/^v[1-9][0-9]*$/),
    MASTER_KEY_V1: masterKeySchema,
    MASTER_KEY_V2: masterKeySchema.optional(),
    MASTER_KEY_V3: masterKeySchema.optional(),
    WORKER_WEBHOOK_SECRET: z.string().min(32),
    READ_ONLY_MODE: booleanFromEnvironment,
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
    OPS_WEBHOOK_URL: httpsUrlSchema.optional(),
    NEXT_PUBLIC_BUILD_SHA: z
      .string()
      .regex(/^[a-f0-9]{7,40}$/i)
      .optional(),
  })
  .superRefine((value, context) => {
    const hasAccessKey = value.S3_ACCESS_KEY_ID !== undefined;
    const hasSecretKey = value.S3_SECRET_ACCESS_KEY !== undefined;

    if (hasAccessKey !== hasSecretKey) {
      context.addIssue({
        code: "custom",
        path: ["S3_ACCESS_KEY_ID"],
        message:
          "S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be supplied together",
      });
    }

    if (
      value.S3_SECRET_ACCESS_KEY !== undefined &&
      /^(changeme|change-me|your[-_ ]secret|example|placeholder)$/i.test(
        value.S3_SECRET_ACCESS_KEY,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["S3_SECRET_ACCESS_KEY"],
        message: "S3_SECRET_ACCESS_KEY must not use a placeholder value",
      });
    }

    if (
      value.BACKUP_PRIVATE_BUCKET !== undefined &&
      [value.PRIVATE_REVIEW_BUCKET, value.PUBLIC_CDN_BUCKET].includes(
        value.BACKUP_PRIVATE_BUCKET,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["BACKUP_PRIVATE_BUCKET"],
        message: "Backup private bucket must differ from primary buckets",
      });
    }

    if (value.PRIVATE_REVIEW_BUCKET === value.PUBLIC_CDN_BUCKET) {
      context.addIssue({
        code: "custom",
        path: ["PUBLIC_CDN_BUCKET"],
        message: "Private and public buckets must be different",
      });
    }

    if (
      value.STORAGE_FAILOVER_MODE &&
      value.BACKUP_PRIVATE_BUCKET === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["BACKUP_PRIVATE_BUCKET"],
        message:
          "BACKUP_PRIVATE_BUCKET is required when storage failover is enabled",
      });
    }

    const bucketNames = [
      value.PRIVATE_REVIEW_BUCKET,
      value.PUBLIC_CDN_BUCKET,
      value.BACKUP_PRIVATE_BUCKET,
    ].filter((bucket): bucket is string => bucket !== undefined);

    if (value.APP_ENV === "production") {
      for (const bucket of bucketNames) {
        if (!bucket.includes("-prod")) {
          context.addIssue({
            code: "custom",
            path: ["PRIVATE_REVIEW_BUCKET"],
            message: "Production bucket names must include -prod",
          });
          break;
        }
      }

      if (value.S3_ENDPOINT !== undefined) {
        const endpoint = new URL(value.S3_ENDPOINT);
        if (["localhost", "127.0.0.1", "::1"].includes(endpoint.hostname)) {
          context.addIssue({
            code: "custom",
            path: ["S3_ENDPOINT"],
            message: "Production storage endpoint must not use localhost",
          });
        }
      }
    } else if (bucketNames.some((bucket) => bucket.includes("-prod"))) {
      context.addIssue({
        code: "custom",
        path: ["PRIVATE_REVIEW_BUCKET"],
        message: "Non-production environments must not use production buckets",
      });
    }

    const configuredKeys = new Map<string, string>([
      ["v1", value.MASTER_KEY_V1],
      ...(value.MASTER_KEY_V2 === undefined
        ? []
        : [["v2", value.MASTER_KEY_V2] as const]),
      ...(value.MASTER_KEY_V3 === undefined
        ? []
        : [["v3", value.MASTER_KEY_V3] as const]),
    ]);

    if (!configuredKeys.has(value.MASTER_KEY_CURRENT_VERSION)) {
      context.addIssue({
        code: "custom",
        path: ["MASTER_KEY_CURRENT_VERSION"],
        message: "Current master-key version must be configured",
      });
    }

    const placeholderKeys = new Set([
      "0".repeat(64),
      "1".repeat(64),
      "0123456789abcdef".repeat(4),
    ]);
    for (const [version, key] of configuredKeys) {
      if (placeholderKeys.has(key)) {
        context.addIssue({
          code: "custom",
          path: [`MASTER_KEY_${version.toUpperCase()}`],
          message: "Master key must not use a known placeholder value",
        });
      }
    }

    const fingerprints = new Map<string, string>();
    for (const [version, key] of configuredKeys) {
      const fingerprint = key.toLowerCase();
      const previousVersion = fingerprints.get(fingerprint);
      if (previousVersion !== undefined) {
        context.addIssue({
          code: "custom",
          path: [`MASTER_KEY_${version.toUpperCase()}`],
          message: `Master key must differ from ${previousVersion.toUpperCase()}`,
        });
      }
      fingerprints.set(fingerprint, version);
    }
  });

export type AppEnvironment = z.infer<typeof environmentSchema>;

export function parseEnvironment(
  source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): AppEnvironment {
  return environmentSchema.parse(source);
}
