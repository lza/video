import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import {
  assetAuditLogs,
  assetShareLinks,
  logicalResources,
  logicalTracks,
  mediaAssets,
  mobileHandoffTickets,
  outboxEvents,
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
} from "./schema";

export const insertMediaAssetSchema = createInsertSchema(mediaAssets, {
  originalFilename: (schema) => schema.min(1).max(1024),
  mimeType: (schema) => schema.min(1).max(255),
  byteSize: z.number().int().positive().max(20_000_000_000),
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/).nullable().optional(),
});

export const selectMediaAssetSchema = createSelectSchema(mediaAssets);
export const insertSourceResourceSchema = createInsertSchema(sourceResources);
export const insertLogicalResourceSchema = createInsertSchema(logicalResources);
export const insertStorageMappingSchema = createInsertSchema(storageMappings, {
  sha256: (schema) => schema.regex(/^[a-f0-9]{64}$/),
  byteSize: z.number().int().nonnegative(),
});
export const insertLogicalTrackSchema = createInsertSchema(logicalTracks);
export const insertSegmentSchema = createInsertSchema(segments);
export const insertSegmentTrackSchema = createInsertSchema(segmentTracks);
export const insertTrackArtifactSchema = createInsertSchema(trackArtifacts);
export const insertPackagingPlanSchema = createInsertSchema(packagingPlans);
export const insertPackagingExecutionSchema = createInsertSchema(packagingExecutions);
export const insertSubtitleSchema = createInsertSchema(subtitles);
export const insertVisualTaskSchema = createInsertSchema(visualTasks);
export const insertPlaybackTicketSchema = createInsertSchema(playbackTickets);
export const insertMobileHandoffTicketSchema = createInsertSchema(mobileHandoffTickets);
export const insertAssetShareLinkSchema = createInsertSchema(assetShareLinks);
export const insertOutboxEventSchema = createInsertSchema(outboxEvents);
export const insertAssetAuditLogSchema = createInsertSchema(assetAuditLogs);

export const uuidV7Schema = z.string().uuid().refine(
  (value) => value[14] === "7",
  "Expected UUIDv7",
);

export const moneyDecimalSchema = z
  .string()
  .regex(/^-?(0|[1-9]\d{0,14})(\.\d{1,4})?$/, "Expected NUMERIC(19,4) decimal string");

export const assetCursorSchema = z.object({
  createdAt: z.iso.datetime({ offset: true }),
  id: uuidV7Schema,
});
