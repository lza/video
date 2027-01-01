import { describe, expect, it } from "vitest";
import { environmentSchema, parseEnvironment } from "./env";

const key1 = "a1b2c3d4".repeat(8);
const key2 = "d4c3b2a1".repeat(8);

function validEnvironment(overrides: Record<string, string | undefined> = {}) {
  return {
    APP_ENV: "development",
    DATABASE_POOL_URL: "postgresql://localhost:5432/video",
    S3_REGION: "ap-southeast-1",
    PRIVATE_REVIEW_BUCKET: "video-private",
    PUBLIC_CDN_BUCKET: "video-public",
    PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
    PRIVATE_CDN_DOMAIN: "https://private.example.test",
    MASTER_KEY_CURRENT_VERSION: "v1",
    MASTER_KEY_V1: key1,
    WORKER_WEBHOOK_SECRET: "x".repeat(32),
    ...overrides,
  };
}

describe("environment configuration", () => {
  it("parses a valid environment and defaults boolean flags to false", () => {
    const result = parseEnvironment(validEnvironment());
    expect(result.APP_ENV).toBe("development");
    expect(result.STORAGE_FAILOVER_MODE).toBe(false);
    expect(result.READ_ONLY_MODE).toBe(false);
    expect(result.DATABASE_READ_POOL_URL).toBeUndefined();
  });

  it("allows static S3 credentials to be omitted together for workload identity", () => {
    expect(environmentSchema.safeParse(validEnvironment()).success).toBe(true);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          S3_ACCESS_KEY_ID: "access",
          S3_SECRET_ACCESS_KEY: "secret",
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects only one half of a static credential pair", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          S3_ACCESS_KEY_ID: "access",
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          S3_SECRET_ACCESS_KEY: "secret",
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects placeholder static secrets", () => {
    const result = environmentSchema.safeParse(
      validEnvironment({
        S3_ACCESS_KEY_ID: "access",
        S3_SECRET_ACCESS_KEY: "changeme",
      }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects identical private and public buckets", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          PUBLIC_CDN_BUCKET: "video-private",
        }),
      ).success,
    ).toBe(false);
  });

  it("requires a backup bucket when failover is enabled", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          STORAGE_FAILOVER_MODE: "true",
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          STORAGE_FAILOVER_MODE: "true",
          BACKUP_PRIVATE_BUCKET: "video-backup",
        }),
      ).success,
    ).toBe(true);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          STORAGE_FAILOVER_MODE: "true",
          BACKUP_PRIVATE_BUCKET: "video-private",
        }),
      ).success,
    ).toBe(false);
  });

  it("enforces production bucket names and rejects localhost endpoints", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          APP_ENV: "production",
          PRIVATE_REVIEW_BUCKET: "video-private-prod",
          PUBLIC_CDN_BUCKET: "video-public-prod",
          S3_ENDPOINT: "http://localhost:9000",
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          APP_ENV: "production",
          PRIVATE_REVIEW_BUCKET: "video-private-prod",
          PUBLIC_CDN_BUCKET: "video-public-prod",
          S3_ENDPOINT: "https://s3.example.test",
        }),
      ).success,
    ).toBe(true);
  });

  it("prevents non-production environments from using production buckets", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          PRIVATE_REVIEW_BUCKET: "video-private-prod",
        }),
      ).success,
    ).toBe(false);
  });

  it("validates optional read replica URL and current key version syntax", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          DATABASE_READ_POOL_URL:
            "postgresql://localhost:5432/video_read",
        }),
      ).success,
    ).toBe(true);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          DATABASE_READ_POOL_URL: "https://reader.example.test",
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({ MASTER_KEY_CURRENT_VERSION: "current" }),
      ).success,
    ).toBe(false);
  });

  it("requires the current master key version to be configured", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          MASTER_KEY_CURRENT_VERSION: "v2",
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts three distinct active key versions", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          MASTER_KEY_CURRENT_VERSION: "v3",
          MASTER_KEY_V2: key2,
          MASTER_KEY_V3: "33".repeat(32),
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects duplicate active master keys", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          MASTER_KEY_V2: key1,
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          MASTER_KEY_V2: key2,
          MASTER_KEY_CURRENT_VERSION: "v2",
        }),
      ).success,
    ).toBe(true);
  });

  it("allows local HTTP endpoints but rejects remote HTTP endpoints", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          S3_ENDPOINT: "http://localhost:9000",
        }),
      ).success,
    ).toBe(true);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          S3_ENDPOINT: "http://storage.example.test",
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({ S3_ENDPOINT: "ftp://storage.example.test" }),
      ).success,
    ).toBe(false);
  });

  it("rejects known placeholder master keys", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          MASTER_KEY_V1: "0".repeat(64),
        }),
      ).success,
    ).toBe(false);
  });

  it("validates optional endpoint and boolean values", () => {
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          STORAGE_FAILOVER_MODE: "yes",
        }),
      ).success,
    ).toBe(false);
    expect(
      environmentSchema.safeParse(
        validEnvironment({
          OTEL_EXPORTER_OTLP_ENDPOINT: "not-a-url",
        }),
      ).success,
    ).toBe(false);
  });

  it("ignores unrelated process environment variables", () => {
    expect(
      parseEnvironment({
        ...validEnvironment(),
        PATH: "/usr/bin",
        HOME: "/tmp",
      }).APP_ENV,
    ).toBe("development");
  });

  it("throws on invalid required configuration", () => {
    expect(() => parseEnvironment({})).toThrow();
  });
});
