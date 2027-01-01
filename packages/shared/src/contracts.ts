import { z } from "zod";

export const ASSET_STATUS_VALUES = [
  "UPLOADING",
  "ABORTED",
  "TRANSCODING",
  "FAILED",
  "REVIEW_READY",
  "PUBLISHING",
  "PUBLISHED",
] as const;

export const STORAGE_PURPOSE_VALUES = [
  "SOURCE",
  "REVIEW",
  "ARCHIVE",
  "PUBLIC",
  "VISUAL",
] as const;

export const RESOURCE_TYPE_VALUES = [
  "VIDEO_SOURCE",
  "AUDIO_SOURCE",
  "SUBTITLE_SOURCE",
  "VIDEO_MANIFEST",
  "AUDIO_TRACK",
  "SUBTITLE",
  "VISUAL",
  "OTHER",
] as const;

export const TRACK_TYPE_VALUES = ["VIDEO", "AUDIO"] as const;
export const VALIDATION_STATUS_VALUES = ["PENDING", "VALID", "INVALID"] as const;
export const SUBTITLE_SOURCE_TYPE_VALUES = ["UPLOAD", "EMBEDDED"] as const;
export const SUBTITLE_STATUS_VALUES = [
  "PENDING",
  "PROCESSING",
  "SUCCEEDED",
  "FAILED",
] as const;
export const TICKET_STATUS_VALUES = [
  "ACTIVE",
  "CLAIMED",
  "CONSUMED",
  "REVOKED",
] as const;

export const assetStatusSchema = z.enum(ASSET_STATUS_VALUES);
export const storagePurposeSchema = z.enum(STORAGE_PURPOSE_VALUES);
export const resourceTypeSchema = z.enum(RESOURCE_TYPE_VALUES);
export const trackTypeSchema = z.enum(TRACK_TYPE_VALUES);
export const validationStatusSchema = z.enum(VALIDATION_STATUS_VALUES);
export const subtitleSourceTypeSchema = z.enum(SUBTITLE_SOURCE_TYPE_VALUES);
export const subtitleStatusSchema = z.enum(SUBTITLE_STATUS_VALUES);
export const ticketStatusSchema = z.enum(TICKET_STATUS_VALUES);

export const uuidV7Schema = z
  .string()
  .uuid()
  .refine((value) => value[14] === "7", "Expected UUIDv7");

export const moneyDecimalSchema = z.string().regex(
  /^-?(0|[1-9]\d{0,14})(\.\d{1,4})?$/,
  "Expected NUMERIC(19,4) decimal string",
);

export const assetCursorSchema = z
  .object({
    createdAt: z.iso.datetime({ offset: true }),
    id: uuidV7Schema,
  })
  .strict();

export const assetCursorTokenSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+$/, "Expected base64url cursor");

const resourceUrlSchema = z.url().refine((value) => {
  const protocol = new URL(value).protocol;
  return protocol === "https:" || protocol === "http:";
}, "Resource URL must use HTTP or HTTPS");

export const assetResourceDtoSchema = z
  .object({
    resourceId: uuidV7Schema,
    type: resourceTypeSchema,
    purpose: storagePurposeSchema,
    mimeType: z.string().min(1).max(255),
    byteSize: z.number().int().nonnegative(),
    url: resourceUrlSchema,
    expiresAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export const trackResourceDtoSchema = z
  .object({
    trackId: uuidV7Schema,
    type: trackTypeSchema,
    resource: assetResourceDtoSchema,
  })
  .strict();

export const subtitleTrackDtoSchema = z
  .object({
    subtitleId: uuidV7Schema,
    sourceType: subtitleSourceTypeSchema,
    language: z.string().min(1).max(35).nullable(),
    isDefault: z.boolean(),
    order: z.number().int().nonnegative(),
    processingStatus: subtitleStatusSchema,
    validationStatus: validationStatusSchema,
    resource: assetResourceDtoSchema,
  })
  .strict();

export const assetDtoSchema = z
  .object({
    id: uuidV7Schema,
    status: assetStatusSchema,
    originalFilename: z.string().min(1).max(1024),
    mimeType: z.string().min(1).max(255),
    byteSize: z.number().int().positive(),
    durationMs: z.number().int().nonnegative().nullable(),
    progressPercent: z.number().int().min(0).max(100),
    failureStage: z.string().max(64).nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
    publishedAt: z.iso.datetime({ offset: true }).nullable(),
    source: assetResourceDtoSchema.optional(),
    videoTracks: z.array(trackResourceDtoSchema),
    audioTracks: z.array(trackResourceDtoSchema),
    subtitleTracks: z.array(subtitleTrackDtoSchema),
    mpd: assetResourceDtoSchema.optional(),
    m3u8: assetResourceDtoSchema.optional(),
    posterWebp: assetResourceDtoSchema.optional(),
    posterJpg: assetResourceDtoSchema.optional(),
    thumbnailsVtt: assetResourceDtoSchema.optional(),
    sprites: z.array(assetResourceDtoSchema),
  })
  .strict();

export const assetListResponseDtoSchema = z
  .object({
    items: z.array(assetDtoSchema),
    nextCursor: assetCursorTokenSchema.nullable(),
  })
  .strict();

export const ASSET_SAFE_FIELD_NAMES = [
  "id",
  "status",
  "originalFilename",
  "mimeType",
  "byteSize",
  "durationMs",
  "progressPercent",
  "failureStage",
  "createdAt",
  "updatedAt",
  "publishedAt",
] as const;

export const API_ERROR_CODE_VALUES = [
  "INVALID_MEDIA_CONTAINER",
  "INVALID_CURSOR_FORMAT",
  "TICKET_EXPIRED_OR_USED",
  "STATE_CONFLICT",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMIT_EXCEEDED",
  "SYSTEM_READ_ONLY_MAINTENANCE",
] as const;

export const apiErrorDtoSchema = z
  .object({
    code: z.enum(API_ERROR_CODE_VALUES),
    message: z.string().min(1).max(512),
  })
  .strict();

export const TARGET_SPEC_VALUES = [
  "av1_4k",
  "av1_1080p",
  "av1_720p",
  "h264_720p",
] as const;

export const encryptedClearKeyEnvelopeSchema = z
  .string()
  .max(8192)
  .regex(/^v[123]:[a-f0-9]{24}:[a-f0-9]{32}:[a-f0-9]+$/);

export const startMasterPayloadSchema = z
  .object({
    assetId: uuidV7Schema,
    jobId: uuidV7Schema,
    rawKey: z.string().min(1),
    rawExtension: z.string().regex(/^\.[a-z0-9]{1,8}$/),
    rawFileSize: z.number().int().positive(),
  })
  .strict();

export const startChunkPayloadSchema = z
  .object({
    assetId: uuidV7Schema,
    jobId: uuidV7Schema,
    chunkIndex: z.number().int().nonnegative(),
    totalChunks: z.number().int().positive(),
    chunkKey: z.string().min(1),
    chunkStartSec: z.number().nonnegative(),
    targetSpecs: z.array(z.enum(TARGET_SPEC_VALUES)).min(1),
    fpsFilter: z.string().min(1),
    videoFilterPrefix: z.string().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.chunkIndex >= value.totalChunks) {
      context.addIssue({
        code: "custom",
        path: ["chunkIndex"],
        message: "chunkIndex must be less than totalChunks",
      });
    }
  });

export const startPackagerPayloadSchema = z
  .object({
    assetId: uuidV7Schema,
    jobId: uuidV7Schema,
    totalChunks: z.number().int().positive(),
    durationSec: z.number().positive(),
    audioTracks: z
      .array(
        z
          .object({
            index: z.number().int().nonnegative(),
            lang: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/),
            key: z.string().min(1),
          })
          .strict(),
      )
      .max(2),
    targetSpecs: z.array(z.enum(TARGET_SPEC_VALUES)).min(1),
    encryptedClearKey: encryptedClearKeyEnvelopeSchema,
  })
  .strict();

export const startPublisherPayloadSchema = z
  .object({
    assetId: uuidV7Schema,
    expectedFileCount: z.number().int().positive(),
  })
  .strict();

export const base64Url16ByteSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export const clearKeyJwkSchema = z
  .object({
    kty: z.literal("oct"),
    alg: z.literal("A128CTR"),
    k: base64Url16ByteSchema,
    kid: base64Url16ByteSchema,
  })
  .strict();

export const clearKeyResponseSchema = z
  .object({
    keys: z.array(clearKeyJwkSchema).min(1),
    type: z.literal("temporary"),
  })
  .strict();

export type AssetStatus = z.infer<typeof assetStatusSchema>;
export type StoragePurpose = z.infer<typeof storagePurposeSchema>;
export type ResourceType = z.infer<typeof resourceTypeSchema>;
export type TrackType = z.infer<typeof trackTypeSchema>;
export type AssetDTO = z.infer<typeof assetDtoSchema>;
export type AssetResourceDTO = z.infer<typeof assetResourceDtoSchema>;
export type AssetListResponseDTO = z.infer<typeof assetListResponseDtoSchema>;
export type SubtitleTrackDTO = z.infer<typeof subtitleTrackDtoSchema>;
export type AssetCursor = z.infer<typeof assetCursorSchema>;
export type ApiErrorDTO = z.infer<typeof apiErrorDtoSchema>;
export type ClearKeyResponseDTO = z.infer<typeof clearKeyResponseSchema>;
export type StartMasterPayload = z.infer<typeof startMasterPayloadSchema>;
export type StartChunkPayload = z.infer<typeof startChunkPayloadSchema>;
export type StartPackagerPayload = z.infer<typeof startPackagerPayloadSchema>;
export type StartPublisherPayload = z.infer<typeof startPublisherPayloadSchema>;
