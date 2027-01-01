import { describe, expect, it } from "vitest";
import {
  API_ERROR_CODE_VALUES,
  ASSET_SAFE_FIELD_NAMES,
  apiErrorDtoSchema,
  assetCursorSchema,
  assetCursorTokenSchema,
  assetResourceDtoSchema,
  assetDtoSchema,
  assetListResponseDtoSchema,
  clearKeyResponseSchema,
  moneyDecimalSchema,
  startChunkPayloadSchema,
  startMasterPayloadSchema,
  startPackagerPayloadSchema,
  startPublisherPayloadSchema,
  subtitleTrackDtoSchema,
  uuidV7Schema,
} from "./contracts";

const assetId = "018f47c2-7b3a-7cc0-8c4e-9b7d8f6a1234";
const resourceId = "018f47c2-7b3a-7cc0-8c4e-9b7d8f6a1235";

describe("shared contracts", () => {
  it("validates UUIDv7 and rejects other UUID versions", () => {
    expect(uuidV7Schema.safeParse(assetId).success).toBe(true);
    expect(
      uuidV7Schema.safeParse("018f47c2-7b3a-4cc0-8c4e-9b7d8f6a1234").success,
    ).toBe(false);
  });

  it("validates decimal strings without floating point coercion", () => {
    expect(moneyDecimalSchema.parse("123456789012345.1234")).toBe(
      "123456789012345.1234",
    );
    expect(moneyDecimalSchema.safeParse("01.20").success).toBe(false);
    expect(moneyDecimalSchema.safeParse("1.12345").success).toBe(false);
  });

  it("validates stable asset cursors", () => {
    expect(
      assetCursorSchema.safeParse({
        createdAt: "2027-01-01T00:00:00.000Z",
        id: assetId,
      }).success,
    ).toBe(true);
    expect(
      assetCursorSchema.safeParse({
        createdAt: "not-a-date",
        id: assetId,
      }).success,
    ).toBe(false);
  });

  it("accepts safe AssetDTO and rejects internal storage credentials", () => {
    const resource = {
      resourceId,
      type: "VIDEO_SOURCE",
      purpose: "SOURCE",
      mimeType: "video/mp4",
      byteSize: 1024,
      url: "https://cdn.example.test/assets/video.mp4",
    };
    const asset = {
      id: assetId,
      status: "REVIEW_READY",
      originalFilename: "source.mp4",
      mimeType: "video/mp4",
      byteSize: 1024,
      durationMs: 1200,
      progressPercent: 100,
      failureStage: null,
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
      publishedAt: null,
      source: resource,
      videoTracks: [{ trackId: resourceId, type: "VIDEO", resource }],
      audioTracks: [],
      subtitleTracks: [],
      sprites: [],
    };
    expect(assetDtoSchema.parse(asset)).toEqual(asset);
    for (const field of ASSET_SAFE_FIELD_NAMES) {
      expect(field in assetDtoSchema.shape).toBe(true);
    }
    expect(
      assetDtoSchema.safeParse({ ...asset, encryptedClearKey: "secret" })
        .success,
    ).toBe(false);
    expect(
      assetDtoSchema.safeParse({
        ...asset,
        source: { ...resource, objectKey: "private/raw/source.mp4" },
      }).success,
    ).toBe(false);
  });

  it("validates asset list response cursor and API error code catalog", () => {
    expect(
      assetListResponseDtoSchema.safeParse({
        items: [],
        nextCursor: "eyJpZCI6IjAxOGY0N2MyLTdiM2EtN2NjMC04YzRlLTliN2Q4ZjZhMTIzNCJ9",
      }).success,
    ).toBe(true);
    expect(assetListResponseDtoSchema.safeParse({ items: [], nextCursor: "?" }).success).toBe(false);
    expect(API_ERROR_CODE_VALUES).toContain("SYSTEM_READ_ONLY_MAINTENANCE");
    expect(assetCursorTokenSchema.safeParse("eyJpZCI6ImFzc2V0In0").success).toBe(true);
    expect(assetCursorTokenSchema.safeParse("?").success).toBe(false);
    expect(
      apiErrorDtoSchema.safeParse({
        code: "STATE_CONFLICT",
        message: "The asset changed",
      }).success,
    ).toBe(true);
    expect(
      apiErrorDtoSchema.safeParse({ code: "UNKNOWN", message: "failure" })
        .success,
    ).toBe(false);
  });

  it("validates resource and subtitle DTO boundaries", () => {
    const resource = {
      resourceId,
      type: "SUBTITLE",
      purpose: "REVIEW",
      mimeType: "text/vtt",
      byteSize: 12,
      url: "https://cdn.example.test/subtitle.vtt",
    };
    expect(assetResourceDtoSchema.safeParse(resource).success).toBe(true);
    expect(
      assetResourceDtoSchema.safeParse({
        ...resource,
        url: "http://localhost:3000/subtitle.vtt",
      }).success,
    ).toBe(true);
    expect(
      assetResourceDtoSchema.safeParse({
        ...resource,
        url: "ftp://cdn.example.test/subtitle.vtt",
      }).success,
    ).toBe(false);
    expect(
      subtitleTrackDtoSchema.safeParse({
        subtitleId: resourceId,
        sourceType: "UPLOAD",
        language: null,
        isDefault: true,
        order: 0,
        processingStatus: "SUCCEEDED",
        validationStatus: "VALID",
        resource,
      }).success,
    ).toBe(true);
    expect(
      subtitleTrackDtoSchema.safeParse({
        subtitleId: resourceId,
        sourceType: "UPLOAD",
        language: null,
        isDefault: true,
        order: -1,
        processingStatus: "SUCCEEDED",
        validationStatus: "VALID",
        resource,
      }).success,
    ).toBe(false);
  });

  it("validates worker payload boundaries", () => {
    const base = { assetId, jobId: resourceId };
    expect(
      startMasterPayloadSchema.safeParse({
        ...base,
        rawKey: `assets/${assetId}/raw/source.mp4`,
        rawExtension: ".mp4",
        rawFileSize: 100,
      }).success,
    ).toBe(true);
    expect(
      startMasterPayloadSchema.safeParse({
        ...base,
        rawKey: "raw/source.mp4",
        rawExtension: "mp4",
        rawFileSize: 0,
      }).success,
    ).toBe(false);

    const chunk = {
      ...base,
      chunkIndex: 0,
      totalChunks: 2,
      chunkKey: `temp/${assetId}/chunks/raw_000.mp4`,
      chunkStartSec: 0,
      targetSpecs: ["av1_1080p"],
      fpsFilter: "fps=30",
      videoFilterPrefix: "setsar=1",
    };
    expect(startChunkPayloadSchema.safeParse(chunk).success).toBe(true);
    expect(
      startChunkPayloadSchema.safeParse({ ...chunk, chunkIndex: 2 }).success,
    ).toBe(false);

    const envelope = `v1:${"a".repeat(24)}:${"b".repeat(32)}:${"c".repeat(32)}`;
    expect(
      encryptedClearKeyEnvelopeSchema.safeParse(
        `v3:${"a".repeat(24)}:${"b".repeat(32)}:${"c".repeat(32)}`,
      ).success,
    ).toBe(true);
    expect(
      startPackagerPayloadSchema.safeParse({
        ...base,
        totalChunks: 2,
        durationSec: 12,
        audioTracks: [{ index: 0, lang: "zho", key: `temp/${assetId}/audio_0.m4a` }],
        targetSpecs: ["h264_720p"],
        encryptedClearKey: envelope,
      }).success,
    ).toBe(true);
    expect(
      startPackagerPayloadSchema.safeParse({
        ...base,
        totalChunks: 2,
        durationSec: 12,
        audioTracks: [
          { index: 0, lang: "zho", key: "temp/a" },
          { index: 1, lang: "eng", key: "temp/b" },
          { index: 2, lang: "jpn", key: "temp/c" },
        ],
        targetSpecs: ["h264_720p"],
        encryptedClearKey: envelope,
      }).success,
    ).toBe(false);
    expect(
      startPackagerPayloadSchema.safeParse({
        ...base,
        totalChunks: 0,
        durationSec: 0,
        audioTracks: [],
        targetSpecs: [],
        encryptedClearKey: "bad",
      }).success,
    ).toBe(false);
    expect(
      startPublisherPayloadSchema.safeParse({
        assetId,
        expectedFileCount: 348,
      }).success,
    ).toBe(true);
    expect(
      startPublisherPayloadSchema.safeParse({
        assetId,
        expectedFileCount: 0,
      }).success,
    ).toBe(false);
  });

  it("validates temporary ClearKey JWK responses", () => {
    const key = "A".repeat(22);
    expect(
      clearKeyResponseSchema.safeParse({
        keys: [{ kty: "oct", alg: "A128CTR", k: key, kid: key }],
        type: "temporary",
      }).success,
    ).toBe(true);
    expect(
      clearKeyResponseSchema.safeParse({
        keys: [{ kty: "RSA", alg: "A128CTR", k: "bad", kid: key }],
        type: "temporary",
      }).success,
    ).toBe(false);
  });
});
