import { describe, expect, it } from "vitest";
import {
  SAFE_ASSET_COLUMNS,
  selectSafeAssetSchema,
  insertUploadSessionSchema,
  insertAssetShareLinkSchema,
} from "./validation";

describe("safe Asset projection", () => {
  it("contains only approved public Asset columns", () => {
    expect(Object.keys(SAFE_ASSET_COLUMNS).sort()).toEqual([
      "byteSize",
      "createdAt",
      "durationMs",
      "failureStage",
      "id",
      "mimeType",
      "originalFilename",
      "progressPercent",
      "publishedAt",
      "status",
      "updatedAt",
    ]);
  });

  it("does not expose idempotency, source digest, failure detail or metadata", () => {
    const projected = Object.keys(SAFE_ASSET_COLUMNS);
    expect(projected).not.toContain("clientRequestId");
    expect(projected).not.toContain("sourceSha256");
    expect(projected).not.toContain("failureReason");
    expect(projected).not.toContain("metadata");
  });

  it("validates a safe selected Asset record", () => {
    expect(
      selectSafeAssetSchema.safeParse({
        id: "018f0f4e-7b2c-7abc-8def-0123456789ab",
        status: "UPLOADING",
        originalFilename: "source.mp4",
        mimeType: "video/mp4",
        byteSize: 1024,
        durationMs: null,
        progressPercent: 0,
        failureStage: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        publishedAt: null,
      }).success,
    ).toBe(true);
  });
});

describe("WP-04 persistence validation", () => {
  it("validates upload session size and part invariants", () => {
    const valid = {
      assetId: "018f0f4e-7b2c-7abc-8def-0123456789ab",
      sourceResourceId: "018f0f4e-7b2c-7abc-8def-0123456789ac",
      objectKey: "assets/018f0f4e-7b2c-7abc-8def-0123456789ab/raw/source.mp4",
      providerUploadId: "provider-upload",
      partSizeBytes: 5_242_880,
      expectedByteSize: 5_242_880,
      expectedPartCount: 1,
      expiresAt: new Date("2027-01-02T00:00:00Z"),
    };
    expect(insertUploadSessionSchema.safeParse(valid).success).toBe(true);
    expect(
      insertUploadSessionSchema.safeParse({ ...valid, partSizeBytes: 0 })
        .success,
    ).toBe(false);
    expect(
      insertUploadSessionSchema.safeParse({
        ...valid,
        expectedByteSize: 20_000_000_001,
      }).success,
    ).toBe(false);
  });

  it("enforces ShareLink view-count bounds", () => {
    const valid = {
      assetId: "018f0f4e-7b2c-7abc-8def-0123456789ab",
      tokenDigest: "a".repeat(64),
      maxViews: 3,
      viewCount: 2,
      expiresAt: new Date("2027-01-02T00:00:00Z"),
    };
    expect(insertAssetShareLinkSchema.safeParse(valid).success).toBe(true);
    expect(
      insertAssetShareLinkSchema.safeParse({ ...valid, viewCount: 4 }).success,
    ).toBe(false);
    expect(
      insertAssetShareLinkSchema.safeParse({ ...valid, maxViews: 0 }).success,
    ).toBe(false);
  });
});
