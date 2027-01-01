import { describe, expect, it } from "vitest";
import { SAFE_ASSET_COLUMNS, selectSafeAssetSchema } from "./validation";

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
