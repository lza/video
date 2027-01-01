import process from "node:process";
import { describe, expect, it } from "vitest";
import { getEnvironment, parseEnvironment } from "./env";

const productionKeyV1 =
  "80cdc18f0e3fcefa8c37c74c02ac32f32cdec0819166af6bfbc8f012150de770";
const productionKeyV2 =
  "f3cdc09da61a7cd50ea43cad2871f6db4fe9e3b016ee7e61a40b68437f87370c";
const productionKeyV3 =
  "81303aae90c98b0011df1b6fc21a5988b03d3f4b2ab913ee10a53a7e34324d5e";
const productionWebhookSecret =
  "afb31b63e172005de3ff00b61a9019d59d0fadfa2cf541dc44f65a1d94aec0f4";

const baseEnvironment = () => ({
  APP_ENV: "development",
  DATABASE_POOL_URL: "postgresql://app:secret@localhost:5432/video",
  S3_REGION: "ap-southeast-1",
  S3_ENDPOINT: "http://localhost:9000",
  S3_ACCESS_KEY_ID: "local-access",
  S3_SECRET_ACCESS_KEY: "local-secret",
  PRIVATE_REVIEW_BUCKET: "video-private-dev",
  PUBLIC_CDN_BUCKET: "video-public-dev",
  PUBLIC_CDN_DOMAIN: "http://localhost:3000",
  PRIVATE_CDN_DOMAIN: "http://localhost:3001",
  MASTER_KEY_CURRENT_VERSION: "v1",
  MASTER_KEY_V1: "a".repeat(64),
  WORKER_WEBHOOK_SECRET: "r".repeat(48),
});

describe("environment validation", () => {
  it("parses development settings and applies safe boolean defaults", () => {
    const environment = parseEnvironment(baseEnvironment());
    expect(environment.APP_ENV).toBe("development");
    expect(environment.STORAGE_FAILOVER_MODE).toBe(false);
    expect(environment.READ_ONLY_MODE).toBe(false);
    expect(environment.DATABASE_READ_POOL_URL).toBeUndefined();
  });

  it("reads process environment through the fail-fast getter", () => {
    const environment = baseEnvironment();
    const keys = [
      ...Object.keys(environment),
      "DATABASE_READ_POOL_URL",
      "BACKUP_PRIVATE_BUCKET",
      "STORAGE_FAILOVER_MODE",
      "READ_ONLY_MODE",
      "MASTER_KEY_V2",
      "MASTER_KEY_V3",
      "OTEL_EXPORTER_OTLP_ENDPOINT",
      "OPS_WEBHOOK_URL",
      "NEXT_PUBLIC_BUILD_SHA",
    ];
    const original = new Map(keys.map((key) => [key, process.env[key]]));
    try {
      for (const key of keys) {
        delete process.env[key];
      }
      for (const [key, value] of Object.entries(environment)) {
        process.env[key] = value;
      }
      expect(getEnvironment().APP_ENV).toBe("development");
    } finally {
      for (const key of keys) {
        const value = original.get(key);
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    }
  });

  it("parses explicit boolean values and optional backup settings", () => {
    const environment = parseEnvironment({
      ...baseEnvironment(),
      STORAGE_FAILOVER_MODE: "true",
      READ_ONLY_MODE: "true",
      BACKUP_PRIVATE_BUCKET: "video-backup-dev",
      DATABASE_READ_POOL_URL: "postgres://read:secret@localhost:5432/video",
      OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318",
      OPS_WEBHOOK_URL: "https://ops.example.test/hook",
      NEXT_PUBLIC_BUILD_SHA: "abcdef0123456",
    });
    expect(environment.STORAGE_FAILOVER_MODE).toBe(true);
    expect(environment.READ_ONLY_MODE).toBe(true);
    expect(environment.BACKUP_PRIVATE_BUCKET).toBe("video-backup-dev");
  });

  it("allows the default cloud S3 endpoint and validates required credentials", () => {
    const environment = { ...baseEnvironment(), S3_ENDPOINT: undefined };
    expect(parseEnvironment(environment).S3_ENDPOINT).toBeUndefined();
    expect(() =>
      parseEnvironment({ ...baseEnvironment(), S3_ACCESS_KEY_ID: "" }),
    ).toThrow();
    expect(() =>
      parseEnvironment({ ...baseEnvironment(), S3_REGION: "INVALID_REGION" }),
    ).toThrow();
  });

  it("rejects non-local HTTP CDN domains outside local development", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        PUBLIC_CDN_DOMAIN: "http://cdn.example.test",
      }),
    ).toThrow(/HTTPS/);
  });

  it("rejects non-boolean environment switches", () => {
    expect(() =>
      parseEnvironment({ ...baseEnvironment(), READ_ONLY_MODE: "yes" }),
    ).toThrow();
  });

  it("requires PostgreSQL URLs and valid bucket names", () => {
    expect(() =>
      parseEnvironment({ ...baseEnvironment(), DATABASE_POOL_URL: "http://db" }),
    ).toThrow();
    expect(() =>
      parseEnvironment({ ...baseEnvironment(), PRIVATE_REVIEW_BUCKET: "UPPER" }),
    ).toThrow();
  });

  it("rejects identical public and private buckets", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        PUBLIC_CDN_BUCKET: "video-private-dev",
      }),
    ).toThrow(/different/);
  });

  it("requires a distinct backup bucket when failover is enabled", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        STORAGE_FAILOVER_MODE: "true",
      }),
    ).toThrow(/required/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        BACKUP_PRIVATE_BUCKET: "video-private-dev",
      }),
    ).toThrow(/distinct/);
  });

  it("rejects production buckets without the production suffix and localhost", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        APP_ENV: "production",
        S3_ENDPOINT: "https://s3.example.test",
        PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
        PRIVATE_CDN_DOMAIN: "https://private.example.test",
      }),
    ).toThrow(/-prod/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        APP_ENV: "production",
        PRIVATE_REVIEW_BUCKET: "video-private-prod",
        PUBLIC_CDN_BUCKET: "video-public-prod",
        S3_ENDPOINT: "http://localhost:9000",
        PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
        PRIVATE_CDN_DOMAIN: "https://private.example.test",
      }),
    ).toThrow(/localhost|HTTPS/);
  });

  it("accepts correctly isolated production settings", () => {
    const environment = parseEnvironment({
      ...baseEnvironment(),
      APP_ENV: "production",
      S3_ENDPOINT: "https://s3.ap-southeast-1.example.test",
      PRIVATE_REVIEW_BUCKET: "video-private-prod",
      PUBLIC_CDN_BUCKET: "video-public-prod",
      BACKUP_PRIVATE_BUCKET: "video-backup-prod",
      PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
      PRIVATE_CDN_DOMAIN: "https://private.example.test",
      MASTER_KEY_CURRENT_VERSION: "v2",
      MASTER_KEY_V1: productionKeyV1,
      MASTER_KEY_V2: productionKeyV2,
      WORKER_WEBHOOK_SECRET: productionWebhookSecret,
      OPS_WEBHOOK_URL: "https://ops.example.test/hook",
    });
    expect(environment.APP_ENV).toBe("production");
    expect(environment.MASTER_KEY_CURRENT_VERSION).toBe("v2");
  });

  it("allows the provider default S3 endpoint in production", () => {
    const environment = parseEnvironment({
      ...baseEnvironment(),
      APP_ENV: "production",
      S3_ENDPOINT: undefined,
      PRIVATE_REVIEW_BUCKET: "video-private-prod",
      PUBLIC_CDN_BUCKET: "video-public-prod",
      PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
      PRIVATE_CDN_DOMAIN: "https://private.example.test",
      MASTER_KEY_V1: productionKeyV1,
      WORKER_WEBHOOK_SECRET: productionWebhookSecret,
    });
    expect(environment.S3_ENDPOINT).toBeUndefined();
  });

  it("supports a third key version while preserving distinct historical keys", () => {
    const environment = parseEnvironment({
      ...baseEnvironment(),
      APP_ENV: "production",
      S3_ENDPOINT: "https://s3.example.test",
      PRIVATE_REVIEW_BUCKET: "video-private-prod",
      PUBLIC_CDN_BUCKET: "video-public-prod",
      PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
      PRIVATE_CDN_DOMAIN: "https://private.example.test",
      MASTER_KEY_CURRENT_VERSION: "v3",
      MASTER_KEY_V1: productionKeyV1,
      MASTER_KEY_V2: productionKeyV2,
      MASTER_KEY_V3: productionKeyV3,
      WORKER_WEBHOOK_SECRET: productionWebhookSecret,
    });
    expect(environment.MASTER_KEY_CURRENT_VERSION).toBe("v3");
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        MASTER_KEY_CURRENT_VERSION: "v3",
      }),
    ).toThrow(/V3 master key/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        MASTER_KEY_V2: "b".repeat(64),
        MASTER_KEY_V3: "b".repeat(64),
      }),
    ).toThrow(/different/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        MASTER_KEY_V3: "a".repeat(64),
      }),
    ).toThrow(/different/);
  });

  it("rejects production HTTP endpoints and non-production production buckets", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        APP_ENV: "staging",
        S3_ENDPOINT: "http://storage.example.test",
        PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
        PRIVATE_CDN_DOMAIN: "https://private.example.test",
      }),
    ).toThrow(/HTTP S3/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        PRIVATE_REVIEW_BUCKET: "video-private-prod",
      }),
    ).toThrow(/production buckets/);
  });

  it("rejects low-entropy keys outside development", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        APP_ENV: "staging",
        S3_ENDPOINT: "https://s3.example.test",
        PUBLIC_CDN_DOMAIN: "https://cdn.example.test",
        PRIVATE_CDN_DOMAIN: "https://private.example.test",
      }),
    ).toThrow(/high entropy/);
  });

  it("validates key rotation and rejects placeholder webhook secrets", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        MASTER_KEY_CURRENT_VERSION: "v2",
      }),
    ).toThrow(/V2 master key/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        MASTER_KEY_V2: "a".repeat(64),
      }),
    ).toThrow(/different/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        WORKER_WEBHOOK_SECRET: "replace-me-with-a-random-secret-value",
      }),
    ).toThrow(/placeholder/);
  });

  it("rejects non-HTTPS operations webhooks and malformed build fingerprints", () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        OPS_WEBHOOK_URL: "http://ops.example.test/hook",
      }),
    ).toThrow(/HTTPS/);
    expect(() =>
      parseEnvironment({
        ...baseEnvironment(),
        NEXT_PUBLIC_BUILD_SHA: "not-a-sha",
      }),
    ).toThrow();
  });
});
