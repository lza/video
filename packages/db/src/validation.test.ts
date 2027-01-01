import { describe, expect, it } from "vitest";
import { ASSET_SAFE_FIELD_NAMES } from "@video/shared/contracts";
import {
  SAFE_ASSET_COLUMNS,
  assetCursorSchema,
  insertMediaAssetSchema,
  insertSegmentSchema,
  moneyDecimalSchema,
  selectSafeAssetSchema,
  uuidV7Schema,
} from "./validation";

const assetId = "018f47c2-7b3a-7cc0-8c4e-9b7d8f6a1234";

describe("database validation and safe projections", () => {
  it("keeps the public Asset projection explicitly allow-listed", () => {
    expect(Object.keys(SAFE_ASSET_COLUMNS)).toEqual([
      ...ASSET_SAFE_FIELD_NAMES,
    ]);

    const projected = selectSafeAssetSchema.parse({
      id: assetId,
      status: "REVIEW_READY",
      originalFilename: "source.mp4",
      mimeType: "video/mp4",
      byteSize: 1024,
      durationMs: 1000,
      progressPercent: 100,
      failureStage: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
      publishedAt: null,
      sourceSha256: "a".repeat(64),
      failureReason: "private internal diagnostic",
      metadata: { internal: true },
    });
    expect(projected).not.toHaveProperty("sourceSha256");
    expect(projected).not.toHaveProperty("failureReason");
    expect(projected).not.toHaveProperty("metadata");
    expect(projected.failureStage).toBeNull();
  });

  it("validates UUIDv7, decimal and cursor contracts re-exported from shared", () => {
    expect(uuidV7Schema.safeParse(assetId).success).toBe(true);
    expect(uuidV7Schema.safeParse("018f47c2-7b3a-4cc0-8c4e-9b7d8f6a1234").success).toBe(false);
    expect(moneyDecimalSchema.safeParse("123.4500").success).toBe(true);
    expect(moneyDecimalSchema.safeParse("1.12345").success).toBe(false);
    expect(
      assetCursorSchema.safeParse({
        createdAt: "2027-01-01T00:00:00.000Z",
        id: assetId,
      }).success,
    ).toBe(true);
  });

  it("enforces MediaAsset input bounds and checksum format", () => {
    const valid = {
      clientRequestId: assetId,
      originalFilename: "source.mp4",
      mimeType: "video/mp4",
      byteSize: 1024,
      sourceSha256: "a".repeat(64),
    };
    expect(insertMediaAssetSchema.safeParse(valid).success).toBe(true);
    expect(
      insertMediaAssetSchema.safeParse({
        ...valid,
        byteSize: 0,
      }).success,
    ).toBe(false);
    expect(
      insertMediaAssetSchema.safeParse({
        ...valid,
        sourceSha256: "not-a-checksum",
      }).success,
    ).toBe(false);
  });

  it("requires a positive segment time range", () => {
    const valid = {
      jobId: assetId,
      assetId,
      segmentIndex: 0,
      startMs: 0,
      endMs: 1000,
    };
    expect(insertSegmentSchema.safeParse(valid).success).toBe(true);
    expect(
      insertSegmentSchema.safeParse({ ...valid, endMs: 0 }).success,
    ).toBe(false);
  });
});
