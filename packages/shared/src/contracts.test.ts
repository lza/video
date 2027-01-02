import { describe, expect, it } from "vitest";
import {
  apiErrorSchema,
  assetCountsResponseSchema,
  assetListQuerySchema,
  assetListResponseSchema,
  assetDtoSchema,
  qoeTelemetryRequestSchema,
  startChunkMessageSchema,
  startMasterMessageSchema,
  startPackagerMessageSchema,
  uploadCompleteRequestSchema,
  uploadInitRequestSchema,
  uploadSignPartsRequestSchema,
  workerChunkCompleteRequestSchema,
} from "./contracts";

const id = "018f0f4e-7b2c-7abc-8def-0123456789ab";

describe("shared API and worker contracts", () => {
  it("validates common API error envelopes", () => {
    expect(
      apiErrorSchema.safeParse({
        error: { code: "STATE_CONFLICT", message: "State changed" },
      }).success,
    ).toBe(true);
    expect(
      apiErrorSchema.safeParse({ error: { code: "", message: "" } }).success,
    ).toBe(false);
  });

  it("validates Asset DTOs without exposing object keys or encrypted keys", () => {
    const asset = {
      id,
      status: "UPLOADING",
      originalFilename: "source.mp4",
      mimeType: "video/mp4",
      byteSize: 1024,
      durationMs: null,
      progressPercent: 0,
      failureStage: null,
      createdAt: "2027-01-01T00:00:00Z",
      updatedAt: "2027-01-01T00:00:00Z",
      publishedAt: null,
      videoTracks: [],
      audioTracks: [],
      subtitleTracks: [],
      sprites: [],
    };
    expect(assetDtoSchema.safeParse(asset).success).toBe(true);
    expect(
      assetDtoSchema.safeParse({ ...asset, id: "not-a-uuid" }).success,
    ).toBe(false);
    expect(
      assetDtoSchema.safeParse({
        ...asset,
        id: "550e8400-e29b-41d4-a716-446655440000",
      }).success,
    ).toBe(false);
    expect(
      assetDtoSchema.safeParse({ ...asset, objectKey: "private/internal" })
        .success,
    ).toBe(false);
    expect(assetDtoSchema.safeParse({ ...asset, byteSize: -1 }).success).toBe(
      false,
    );
  });

  it("validates list pagination, asset list and count responses", () => {
    expect(assetListQuerySchema.parse({ limit: "20" }).limit).toBe(20);
    expect(assetListQuerySchema.parse({}).limit).toBeUndefined();
    expect(
      assetListQuerySchema.safeParse({ cursor: "not/base64" }).success,
    ).toBe(false);
    expect(assetListQuerySchema.safeParse({ limit: "1000" }).success).toBe(
      false,
    );
    expect(
      assetListResponseSchema.safeParse({ items: [], nextCursor: null })
        .success,
    ).toBe(true);
    expect(
      assetCountsResponseSchema.safeParse({
        counts: {
          UPLOADING: 0,
          ABORTED: 0,
          TRANSCODING: 0,
          FAILED: 0,
          REVIEW_READY: 0,
          PUBLISHING: 0,
          PUBLISHED: 0,
        },
      }).success,
    ).toBe(true);
  });

  it("validates upload initialization, part signing and completion payloads", () => {
    expect(
      uploadInitRequestSchema.safeParse({
        clientRequestId: id,
        originalFilename: "source.mp4",
        mimeType: "video/mp4",
        byteSize: 1024,
      }).success,
    ).toBe(true);
    expect(
      uploadInitRequestSchema.safeParse({
        clientRequestId: id,
        originalFilename: "",
        mimeType: "video/mp4",
        byteSize: 0,
      }).success,
    ).toBe(false);
    expect(
      uploadSignPartsRequestSchema.safeParse({
        uploadSessionId: id,
        partNumbers: [1, 2],
      }).success,
    ).toBe(true);
    expect(
      uploadSignPartsRequestSchema.safeParse({
        uploadSessionId: id,
        partNumbers: Array.from({ length: 11 }, (_, index) => index + 1),
      }).success,
    ).toBe(false);
    expect(
      uploadSignPartsRequestSchema.safeParse({
        uploadSessionId: id,
        partNumbers: [1, 1],
      }).success,
    ).toBe(false);
    expect(
      uploadCompleteRequestSchema.safeParse({
        uploadSessionId: id,
        parts: [{ partNumber: 1, etag: "etag" }],
      }).success,
    ).toBe(true);
    expect(
      uploadCompleteRequestSchema.safeParse({
        uploadSessionId: id,
        parts: [
          { partNumber: 2, etag: "b" },
          { partNumber: 1, etag: "a" },
        ],
      }).success,
    ).toBe(false);
  });

  it("validates QoE telemetry boundaries and worker chunk callbacks", () => {
    expect(
      qoeTelemetryRequestSchema.safeParse({
        assetId: id,
        startupTimeMs: 0,
        rebufferCount: 10_000,
        rebufferDurationMs: 3_600_000,
        videoCodec: "v".repeat(64),
        selectedHeight: 16_384,
        errorCode: "e".repeat(128),
      }).success,
    ).toBe(true);
    expect(
      qoeTelemetryRequestSchema.safeParse({
        startupTimeMs: 600_000,
        rebufferCount: 0,
        rebufferDurationMs: 0,
        selectedHeight: 1,
      }).success,
    ).toBe(true);
    expect(qoeTelemetryRequestSchema.safeParse({}).success).toBe(false);
    for (const invalid of [
      { startupTimeMs: -1 },
      { startupTimeMs: 600_001 },
      { startupTimeMs: Number.NaN },
      { rebufferCount: -1 },
      { rebufferCount: 1.5 },
      { rebufferCount: 10_001 },
      { rebufferDurationMs: -1 },
      { rebufferDurationMs: 3_600_001 },
      { videoCodec: "v".repeat(65) },
      { selectedHeight: 0 },
      { selectedHeight: 16_385 },
      { errorCode: "e".repeat(129) },
      { assetId: "not-a-uuid", startupTimeMs: 1 },
    ]) {
      expect(qoeTelemetryRequestSchema.safeParse(invalid).success).toBe(false);
    }
    expect(
      workerChunkCompleteRequestSchema.safeParse({
        assetId: id,
        jobId: id,
        chunkIndex: 0,
        totalChunks: 1,
      }).success,
    ).toBe(true);
    expect(
      workerChunkCompleteRequestSchema.safeParse({
        assetId: id,
        jobId: id,
        chunkIndex: 1,
        totalChunks: 1,
      }).success,
    ).toBe(false);
  });

  it("validates worker orchestration message boundaries", () => {
    expect(
      startMasterMessageSchema.safeParse({
        assetId: id,
        jobId: id,
        rawKey: `assets/${id}/raw/source.mp4`,
        rawExtension: ".mp4",
        rawFileSize: 1024,
      }).success,
    ).toBe(true);
    expect(
      startMasterMessageSchema.safeParse({
        assetId: id,
        jobId: id,
        rawKey: `assets/${id}/raw/source.mov`,
        rawExtension: ".mp4",
        rawFileSize: 1024,
      }).success,
    ).toBe(false);
    expect(
      startChunkMessageSchema.safeParse({
        assetId: id,
        jobId: id,
        chunkIndex: 0,
        totalChunks: 1,
        chunkKey: `temp/${id}/chunks/raw_000.mp4`,
        chunkStartSec: 0,
        targetSpecs: ["av1_1080p"],
        fpsFilter: "fps=30",
        videoFilterPrefix: "scale=1920:-2",
      }).success,
    ).toBe(true);
    expect(
      startChunkMessageSchema.safeParse({
        assetId: id,
        jobId: id,
        chunkIndex: 0,
        totalChunks: 1,
        chunkKey: "temp/other/chunks/raw_000.mp4",
        chunkStartSec: 0,
        targetSpecs: ["av1_1080p"],
        fpsFilter: "fps=30",
        videoFilterPrefix: "scale=1920:-2",
      }).success,
    ).toBe(false);
    expect(
      startChunkMessageSchema.safeParse({
        assetId: id,
        jobId: id,
        chunkIndex: 1,
        totalChunks: 1,
        chunkKey: `temp/${id}/chunks/raw_000.mp4`,
        chunkStartSec: 0,
        targetSpecs: ["av1_1080p"],
        fpsFilter: "fps=30",
        videoFilterPrefix: "scale=1920:-2",
      }).success,
    ).toBe(false);
    expect(
      startPackagerMessageSchema.safeParse({
        assetId: id,
        jobId: id,
        totalChunks: 1,
        durationSec: 10,
        audioTracks: [],
        targetSpecs: ["av1_1080p"],
        encryptedClearKey: `v1:${"11".repeat(12)}:${"22".repeat(16)}:aabb`,
      }).success,
    ).toBe(true);
  });
});
