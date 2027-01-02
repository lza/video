import { z } from "zod";

export const uuidSchema = z
  .string()
  .uuid()
  .refine((value) => value[14] === "7", "Expected UUIDv7");
export const isoTimestampSchema = z.iso.datetime({ offset: true });
export const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/i);
export const assetStatusSchema = z.enum([
  "UPLOADING",
  "ABORTED",
  "TRANSCODING",
  "FAILED",
  "REVIEW_READY",
  "PUBLISHING",
  "PUBLISHED",
]);
export const storagePurposeSchema = z.enum([
  "SOURCE",
  "REVIEW",
  "ARCHIVE",
  "PUBLIC",
  "VISUAL",
]);
export const trackTypeSchema = z.enum(["VIDEO", "AUDIO"]);

export const apiErrorSchema = z
  .object({
    error: z.object({
      code: z.string().min(1),
      message: z.string().min(1),
      requestId: z.string().optional(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  })
  .strict();

export const assetResourceDtoSchema = z
  .object({
    resourceId: uuidSchema,
    purpose: storagePurposeSchema,
    url: z.url(),
    contentType: z.string().min(1).optional(),
    byteSize: z.number().int().nonnegative().optional(),
    sha256: sha256Schema.optional(),
  })
  .strict();

export const assetTrackDtoSchema = z.object({
  trackId: uuidSchema,
  type: trackTypeSchema,
  language: z.string().min(1).nullable().optional(),
  codec: z.string().min(1).nullable().optional(),
  resource: assetResourceDtoSchema.optional(),
});

export const subtitleTrackDtoSchema = z.object({
  subtitleId: uuidSchema,
  language: z.string().min(1).nullable(),
  isDefault: z.boolean(),
  order: z.number().int().nonnegative(),
  status: z.enum(["PENDING", "PROCESSING", "SUCCEEDED", "FAILED"]),
  resource: assetResourceDtoSchema.optional(),
});

export const assetDtoSchema = z
  .object({
    id: uuidSchema,
    status: assetStatusSchema,
    originalFilename: z.string().min(1),
    mimeType: z.string().min(1),
    byteSize: z.number().int().positive(),
    durationMs: z.number().int().nonnegative().nullable(),
    progressPercent: z.number().min(0).max(100),
    failureStage: z.string().nullable(),
    createdAt: isoTimestampSchema,
    updatedAt: isoTimestampSchema,
    publishedAt: isoTimestampSchema.nullable(),
    source: assetResourceDtoSchema.optional(),
    videoTracks: z.array(assetTrackDtoSchema),
    audioTracks: z.array(assetTrackDtoSchema),
    subtitleTracks: z.array(subtitleTrackDtoSchema),
    mpd: assetResourceDtoSchema.optional(),
    m3u8: assetResourceDtoSchema.optional(),
    posterWebp: assetResourceDtoSchema.optional(),
    posterJpg: assetResourceDtoSchema.optional(),
    thumbnailsVtt: assetResourceDtoSchema.optional(),
    sprites: z.array(assetResourceDtoSchema),
  })
  .strict();

export const assetListQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: assetStatusSchema.optional(),
  query: z.string().trim().max(256).optional(),
});

export const assetListResponseSchema = z.object({
  items: z.array(assetDtoSchema),
  nextCursor: z.string().nullable(),
});

export const assetCountsResponseSchema = z.object({
  counts: z.record(assetStatusSchema, z.number().int().nonnegative()),
});

export const uploadInitRequestSchema = z.object({
  clientRequestId: uuidSchema,
  originalFilename: z.string().trim().min(1).max(1024),
  mimeType: z.string().min(1).max(255),
  byteSize: z.number().int().positive().max(20_000_000_000),
  sourceSha256: sha256Schema.optional(),
  handoffToken: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
});

export const uploadStatusQuerySchema = z.object({
  uploadSessionId: uuidSchema,
});

export const uploadSignPartsRequestSchema = z.object({
  uploadSessionId: uuidSchema,
  partNumbers: z
    .array(z.number().int().min(1))
    .min(1)
    .max(10)
    .refine((values) => new Set(values).size === values.length),
});

export const uploadCompleteRequestSchema = z
  .object({
    uploadSessionId: uuidSchema,
    parts: z
      .array(
        z.object({
          partNumber: z.number().int().min(1),
          etag: z.string().min(1).max(256),
        }),
      )
      .min(1),
  })
  .refine(
    (value) => {
      const numbers = value.parts.map((part) => part.partNumber);
      return (
        new Set(numbers).size === numbers.length &&
        numbers.every(
          (number, index) => index === 0 || number > (numbers[index - 1] ?? 0),
        )
      );
    },
    {
      message:
        "Multipart completion parts must have unique ascending part numbers",
      path: ["parts"],
    },
  );

export const uploadAbortRequestSchema = z.object({
  uploadSessionId: uuidSchema,
});

export const qoeTelemetryRequestSchema = z
  .object({
    assetId: uuidSchema.optional(),
    startupTimeMs: z.number().finite().min(0).max(600_000).optional(),
    rebufferCount: z.number().int().min(0).max(10_000).optional(),
    rebufferDurationMs: z.number().finite().min(0).max(3_600_000).optional(),
    videoCodec: z.string().max(64).optional(),
    selectedHeight: z.number().int().positive().max(16_384).optional(),
    errorCode: z.string().max(128).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one QoE measurement is required",
  });

export const startMasterMessageSchema = z
  .object({
    assetId: uuidSchema,
    jobId: uuidSchema,
    rawKey: z.string().regex(/^assets\/[0-9a-f-]+\/raw\/[a-zA-Z0-9._-]+$/),
    rawExtension: z.string().regex(/^\.[a-z0-9]{1,10}$/i),
    rawFileSize: z.number().int().positive(),
  })
  .refine(
    (value) =>
      value.rawKey.startsWith(`assets/${value.assetId}/raw/`) &&
      value.rawKey.endsWith(value.rawExtension),
    {
      message: "rawKey must identify the supplied Asset and extension",
      path: ["rawKey"],
    },
  );

export const startChunkMessageSchema = z
  .object({
    assetId: uuidSchema,
    jobId: uuidSchema,
    chunkIndex: z.number().int().nonnegative(),
    totalChunks: z.number().int().positive(),
    chunkKey: z.string().regex(/^temp\/[0-9a-f-]+\/chunks\/[a-zA-Z0-9._-]+$/),
    chunkStartSec: z.number().finite().nonnegative(),
    targetSpecs: z.array(z.string().min(1)).min(1),
    fpsFilter: z.string().min(1),
    videoFilterPrefix: z.string().min(1),
  })
  .refine(
    (value) => value.chunkKey.startsWith(`temp/${value.assetId}/chunks/`),
    {
      message: "chunkKey must belong to the supplied Asset",
      path: ["chunkKey"],
    },
  )
  .refine((value) => value.chunkIndex < value.totalChunks, {
    message: "chunkIndex must be less than totalChunks",
    path: ["chunkIndex"],
  });

export const startPackagerMessageSchema = z.object({
  assetId: uuidSchema,
  jobId: uuidSchema,
  totalChunks: z.number().int().positive(),
  durationSec: z.number().finite().positive(),
  audioTracks: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      lang: z.string().min(2).max(35),
      key: z.string().min(1),
    }),
  ),
  targetSpecs: z.array(z.string().min(1)).min(1),
  encryptedClearKey: z
    .string()
    .regex(/^v[1-9][0-9]*:[a-f0-9]{24}:[a-f0-9]{32}:[a-f0-9]*$/i),
});

export const workerChunkCompleteRequestSchema = z
  .object({
    assetId: uuidSchema,
    jobId: uuidSchema,
    chunkIndex: z.number().int().nonnegative(),
    totalChunks: z.number().int().positive(),
    result: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((value) => value.chunkIndex < value.totalChunks, {
    message: "chunkIndex must be less than totalChunks",
    path: ["chunkIndex"],
  });

export const traceContextSchema = z.object({
  traceparent: z.string().regex(/^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/i),
});

export type AssetDto = z.infer<typeof assetDtoSchema>;
export type AssetResourceDto = z.infer<typeof assetResourceDtoSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
export type UploadInitRequest = z.infer<typeof uploadInitRequestSchema>;
export type UploadSignPartsRequest = z.infer<
  typeof uploadSignPartsRequestSchema
>;
export type UploadCompleteRequest = z.infer<typeof uploadCompleteRequestSchema>;
export type StartMasterMessage = z.infer<typeof startMasterMessageSchema>;
export type StartChunkMessage = z.infer<typeof startChunkMessageSchema>;
export type StartPackagerMessage = z.infer<typeof startPackagerMessageSchema>;
