import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import {
  assetShareLinks,
  logicalResources,
  logicalTracks,
  mediaAssets,
  mobileHandoffTickets,
  outboxEvents,
  outboxHistoryArchive,
  packagingExecutions,
  packagingPlans,
  playbackTickets,
  segmentTracks,
  segments,
  sourceResources,
  storageMappings,
  subtitles,
  trackArtifacts,
  visualTasks,
  uploadSessions,
} from "./schema";

export const uuidV7Schema = z
  .string()
  .uuid()
  .refine((value) => value[14] === "7", "Expected UUIDv7");

export const insertMediaAssetSchema = createInsertSchema(mediaAssets, {
  id: uuidV7Schema.optional(),
  originalFilename: (schema) => schema.min(1).max(1024),
  mimeType: (schema) => schema.min(1).max(255),
  byteSize: z.number().int().positive().max(20_000_000_000),
  sourceSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable()
    .optional(),
});
export const selectMediaAssetSchema = createSelectSchema(mediaAssets, {
  id: uuidV7Schema,
});

export const insertSourceResourceSchema = createInsertSchema(sourceResources, {
  id: uuidV7Schema.optional(),
});
export const selectSourceResourceSchema = createSelectSchema(sourceResources, {
  id: uuidV7Schema,
});
export const insertLogicalResourceSchema = createInsertSchema(
  logicalResources,
  {
    id: uuidV7Schema.optional(),
  },
);
export const selectLogicalResourceSchema = createSelectSchema(
  logicalResources,
  {
    id: uuidV7Schema,
  },
);
export const insertStorageMappingSchema = createInsertSchema(storageMappings, {
  id: uuidV7Schema.optional(),
  sha256: (schema) => schema.regex(/^[a-f0-9]{64}$/),
  byteSize: z.number().int().nonnegative(),
});
export const selectStorageMappingSchema = createSelectSchema(storageMappings, {
  id: uuidV7Schema,
});
export const insertLogicalTrackSchema = createInsertSchema(logicalTracks, {
  id: uuidV7Schema.optional(),
});
export const selectLogicalTrackSchema = createSelectSchema(logicalTracks, {
  id: uuidV7Schema,
});
export const insertSegmentSchema = createInsertSchema(segments, {
  id: uuidV7Schema.optional(),
}).refine((value) => value.endMs > value.startMs, {
  message: "endMs must be greater than startMs",
  path: ["endMs"],
});
export const selectSegmentSchema = createSelectSchema(segments, {
  id: uuidV7Schema,
});
export const insertSegmentTrackSchema = createInsertSchema(segmentTracks, {
  id: uuidV7Schema.optional(),
  byteSize: z.number().int().nonnegative().nullable().optional(),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable()
    .optional(),
});
export const selectSegmentTrackSchema = createSelectSchema(segmentTracks, {
  id: uuidV7Schema,
});
export const insertTrackArtifactSchema = createInsertSchema(trackArtifacts, {
  id: uuidV7Schema.optional(),
  byteSize: z.number().int().nonnegative().nullable().optional(),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable()
    .optional(),
});
export const selectTrackArtifactSchema = createSelectSchema(trackArtifacts, {
  id: uuidV7Schema,
});
export const insertPackagingPlanSchema = createInsertSchema(packagingPlans, {
  id: uuidV7Schema.optional(),
});
export const selectPackagingPlanSchema = createSelectSchema(packagingPlans, {
  id: uuidV7Schema,
});
export const insertPackagingExecutionSchema = createInsertSchema(
  packagingExecutions,
  {
    id: uuidV7Schema.optional(),
  },
);
export const selectPackagingExecutionSchema = createSelectSchema(
  packagingExecutions,
  {
    id: uuidV7Schema,
  },
);
export const insertSubtitleSchema = createInsertSchema(subtitles, {
  id: uuidV7Schema.optional(),
}).refine(
  (value) =>
    value.sourceType === "UPLOAD"
      ? value.sourceResourceId !== null &&
        value.sourceResourceId !== undefined &&
        (value.sourceVideoResourceId === null ||
          value.sourceVideoResourceId === undefined) &&
        (value.embeddedStreamIndex === null ||
          value.embeddedStreamIndex === undefined)
      : (value.sourceResourceId === null ||
          value.sourceResourceId === undefined) &&
        value.sourceVideoResourceId !== null &&
        value.sourceVideoResourceId !== undefined &&
        value.embeddedStreamIndex !== null &&
        value.embeddedStreamIndex !== undefined,
  {
    message: "Subtitle source reference must match sourceType",
    path: ["sourceType"],
  },
);
export const selectSubtitleSchema = createSelectSchema(subtitles, {
  id: uuidV7Schema,
});
export const insertVisualTaskSchema = createInsertSchema(visualTasks, {
  id: uuidV7Schema.optional(),
});
export const selectVisualTaskSchema = createSelectSchema(visualTasks, {
  id: uuidV7Schema,
});
export const insertUploadSessionSchema = createInsertSchema(uploadSessions, {
  id: uuidV7Schema.optional(),
  partSizeBytes: z.number().int().positive(),
  expectedByteSize: z.number().int().positive().max(20_000_000_000),
  expectedPartCount: z.number().int().positive(),
});
export const selectUploadSessionSchema = createSelectSchema(uploadSessions, {
  id: uuidV7Schema,
});
export const insertPlaybackTicketSchema = createInsertSchema(playbackTickets, {
  id: uuidV7Schema.optional(),
});
export const selectPlaybackTicketSchema = createSelectSchema(playbackTickets, {
  id: uuidV7Schema,
});
export const insertMobileHandoffTicketSchema = createInsertSchema(
  mobileHandoffTickets,
  {
    id: uuidV7Schema.optional(),
  },
);
export const selectMobileHandoffTicketSchema = createSelectSchema(
  mobileHandoffTickets,
  {
    id: uuidV7Schema,
  },
);
export const insertAssetShareLinkSchema = createInsertSchema(assetShareLinks, {
  id: uuidV7Schema.optional(),
}).refine(
  (value) =>
    value.maxViews > 0 &&
    (value.viewCount === undefined ||
      (value.viewCount >= 0 && value.viewCount <= value.maxViews)),
  { message: "Share view count must be within the configured maximum" },
);
export const selectAssetShareLinkSchema = createSelectSchema(assetShareLinks, {
  id: uuidV7Schema,
});
export const insertOutboxEventSchema = createInsertSchema(outboxEvents, {
  id: uuidV7Schema.optional(),
});
export const selectOutboxEventSchema = createSelectSchema(outboxEvents, {
  id: uuidV7Schema,
});
export const insertOutboxHistoryArchiveSchema = createInsertSchema(
  outboxHistoryArchive,
  {
    id: uuidV7Schema.optional(),
  },
);
export const selectOutboxHistoryArchiveSchema = createSelectSchema(
  outboxHistoryArchive,
  {
    id: uuidV7Schema,
  },
);
export const SAFE_ASSET_COLUMNS = {
  id: mediaAssets.id,
  status: mediaAssets.status,
  originalFilename: mediaAssets.originalFilename,
  mimeType: mediaAssets.mimeType,
  byteSize: mediaAssets.byteSize,
  durationMs: mediaAssets.durationMs,
  progressPercent: mediaAssets.progressPercent,
  failureStage: mediaAssets.failureStage,
  createdAt: mediaAssets.createdAt,
  updatedAt: mediaAssets.updatedAt,
  publishedAt: mediaAssets.publishedAt,
} as const;

export const selectSafeAssetSchema = selectMediaAssetSchema.pick({
  id: true,
  status: true,
  originalFilename: true,
  mimeType: true,
  byteSize: true,
  durationMs: true,
  progressPercent: true,
  failureStage: true,
  createdAt: true,
  updatedAt: true,
  publishedAt: true,
});

export const moneyDecimalSchema = z
  .string()
  .regex(
    /^-?(0|[1-9]\d{0,14})(\.\d{1,4})?$/,
    "Expected NUMERIC(19,4) decimal string",
  );

export const assetCursorSchema = z.object({
  createdAt: z.iso.datetime({ offset: true }),
  id: uuidV7Schema,
});
