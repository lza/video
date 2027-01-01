import { describe, expect, it } from "vitest";
import {
  archiveTrackObjectKey,
  encryptedReviewRoot,
  publicAssetObjectKey,
  publicAssetRoot,
  rawSourceObjectKey,
  reviewVisualRoot,
  temporaryAssetRoot,
  temporaryChunkObjectKey,
} from "./paths";

const assetId = "018f0f4e-7b2c-7abc-8def-0123456789ab";
const trackId = "018f0f4e-7b2c-7abc-8def-0123456789ac";

describe("object key builders", () => {
  it("builds raw, encrypted, review visual, archive, public and temporary paths", () => {
    expect(rawSourceObjectKey(assetId, ".MP4")).toBe(
      `assets/${assetId}/raw/source.mp4`,
    );
    expect(encryptedReviewRoot(assetId)).toBe(`assets/${assetId}/enc`);
    expect(reviewVisualRoot(assetId)).toBe(`assets/${assetId}/review-visuals`);
    expect(archiveTrackObjectKey(assetId, "video", trackId, "master.mp4")).toBe(
      `assets/${assetId}/archive/video/${trackId}/master.mp4`,
    );
    expect(publicAssetRoot(assetId)).toBe(`assets/${assetId}/pub`);
    expect(temporaryAssetRoot(assetId)).toBe(`temp/${assetId}`);
    expect(temporaryChunkObjectKey(assetId, "chunk_000.mp4")).toBe(
      `temp/${assetId}/chunks/chunk_000.mp4`,
    );
    expect(publicAssetObjectKey(assetId, "sprites/thumb_000.webp")).toBe(
      `assets/${assetId}/pub/sprites/thumb_000.webp`,
    );
  });

  it("normalizes UUID case", () => {
    expect(publicAssetRoot(assetId.toUpperCase())).toBe(
      `assets/${assetId}/pub`,
    );
  });

  it("rejects invalid UUIDs", () => {
    expect(() => publicAssetRoot("../asset")).toThrow("must be a UUID");
    expect(() =>
      archiveTrackObjectKey(assetId, "audio", "bad-id", "x.m4a"),
    ).toThrow("must be a UUID");
  });

  it("rejects unsafe file extensions and path segments", () => {
    expect(() => rawSourceObjectKey(assetId, "../../x")).toThrow();
    expect(() => temporaryChunkObjectKey(assetId, "../escape")).toThrow();
    expect(() =>
      archiveTrackObjectKey(assetId, "subtitles", trackId, ".."),
    ).toThrow();
    expect(() => publicAssetObjectKey(assetId, "../escape")).toThrow();
    expect(() =>
      publicAssetObjectKey(assetId, "sprites//image.webp"),
    ).toThrow();
  });
});
