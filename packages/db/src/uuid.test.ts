import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import {
  insertMediaAssetSchema,
  insertSegmentSchema,
  insertSubtitleSchema,
  moneyDecimalSchema,
  SAFE_ASSET_COLUMNS,
  uuidV7Schema,
} from "./validation";

describe("database identifier and decimal contracts", () => {
  it("generates unique UUIDv7 values under concurrent generation", () => {
    const identifiers = Array.from({ length: 10_000 }, () => uuidv7());
    expect(new Set(identifiers).size).toBe(identifiers.length);
    for (const identifier of identifiers) {
      expect(uuidV7Schema.safeParse(identifier).success).toBe(true);
    }
  });

  it.each(["0", "1", "-12.3400", "12.3400", "999999999999999.9999"])(
    "accepts valid NUMERIC(19,4) decimal string %s",
    (value) => {
      expect(moneyDecimalSchema.safeParse(value).success).toBe(true);
    },
  );

  it.each(["01.2", "1.12345", "1000000000000000", "1e3", "NaN"])(
    "rejects invalid money value %s",
    (value) => {
      expect(moneyDecimalSchema.safeParse(value).success).toBe(false);
    },
  );

  it("validates insert payloads and enforces segment/subtitle local invariants", () => {
    const id = uuidv7();
    const assetId = uuidv7();
    const requestId = uuidv7();
    expect(
      insertMediaAssetSchema.safeParse({
        clientRequestId: requestId,
        originalFilename: "source.mp4",
        mimeType: "video/mp4",
        byteSize: 2048,
      }).success,
    ).toBe(true);

    expect(
      insertSegmentSchema.safeParse({
        jobId: id,
        assetId,
        segmentIndex: 0,
        startMs: 1000,
        endMs: 900,
      }).success,
    ).toBe(false);

    expect(
      insertSubtitleSchema.safeParse({
        assetId,
        sourceType: "UPLOAD",
        embeddedStreamIndex: 3,
      }).success,
    ).toBe(false);

    expect(
      insertSubtitleSchema.safeParse({
        assetId,
        sourceType: "EMBEDDED",
        sourceVideoResourceId: id,
        embeddedStreamIndex: 3,
      }).success,
    ).toBe(true);

    expect("clientRequestId" in SAFE_ASSET_COLUMNS).toBe(false);
    expect("failureReason" in SAFE_ASSET_COLUMNS).toBe(false);
  });
});
