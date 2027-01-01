import { v7 as uuidv7 } from "uuid";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const id = () => uuid("id").primaryKey().$defaultFn(uuidv7);
const createdAt = (name = "created_at") =>
  timestamp(name, { withTimezone: true, mode: "date" }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow();

export const assetStatus = pgEnum("asset_status", [
  "UPLOADING",
  "ABORTED",
  "TRANSCODING",
  "FAILED",
  "REVIEW_READY",
  "PUBLISHING",
  "PUBLISHED",
]);
export const storagePurpose = pgEnum("storage_purpose", [
  "SOURCE",
  "REVIEW",
  "ARCHIVE",
  "PUBLIC",
  "VISUAL",
]);
export const storageProvider = pgEnum("storage_provider", ["S3"]);
export const validationStatus = pgEnum("validation_status", [
  "PENDING",
  "VALID",
  "INVALID",
]);
export const resourceType = pgEnum("resource_type", [
  "VIDEO_SOURCE",
  "AUDIO_SOURCE",
  "SUBTITLE_SOURCE",
  "VIDEO_MANIFEST",
  "AUDIO_TRACK",
  "SUBTITLE",
  "VISUAL",
  "OTHER",
]);
export const trackType = pgEnum("track_type", ["VIDEO", "AUDIO"]);
export const segmentStatus = pgEnum("segment_status", [
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
]);
export const artifactStatus = pgEnum("artifact_status", [
  "PENDING",
  "MERGING",
  "SUCCEEDED",
  "FAILED",
]);
export const packagingStage = pgEnum("packaging_stage", ["P0", "P1"]);
export const packagingStatus = pgEnum("packaging_status", [
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
]);
export const subtitleSourceType = pgEnum("subtitle_source_type", [
  "UPLOAD",
  "EMBEDDED",
]);
export const subtitleStatus = pgEnum("subtitle_status", [
  "PENDING",
  "PROCESSING",
  "SUCCEEDED",
  "FAILED",
]);
export const visualTaskStatus = pgEnum("visual_task_status", [
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
]);
export const ticketStatus = pgEnum("ticket_status", [
  "ACTIVE",
  "CLAIMED",
  "CONSUMED",
  "REVOKED",
]);
export const outboxStatus = pgEnum("outbox_status", [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
]);
export const uploadSessionStatus = pgEnum("upload_session_status", [
  "ACTIVE",
  "COMPLETING",
  "COMPLETED",
  "ABORTING",
  "ABORTED",
  "EXPIRED",
  "FAILED",
]);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: id(),
    clientRequestId: uuid("client_request_id").notNull(),
    status: assetStatus("status").notNull().default("UPLOADING"),
    originalFilename: varchar("original_filename", { length: 1024 }).notNull(),
    mimeType: varchar("mime_type", { length: 255 }).notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    sourceSha256: varchar("source_sha256", { length: 64 }),
    durationMs: bigint("duration_ms", { mode: "number" }),
    progressPercent: integer("progress_percent").notNull().default(0),
    failureStage: varchar("failure_stage", { length: 64 }),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    publishedAt: timestamp("published_at", {
      withTimezone: true,
      mode: "date",
    }),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (table) => [
    uniqueIndex("media_assets_client_request_id_uq").on(table.clientRequestId),
    index("media_assets_status_created_id_idx").on(
      table.status,
      table.createdAt,
      table.id,
    ),
    check("media_assets_byte_size_positive_ck", sql`${table.byteSize} > 0`),
    check(
      "media_assets_progress_range_ck",
      sql`${table.progressPercent} BETWEEN 0 AND 100`,
    ),
  ],
);

export const sourceResources = pgTable(
  "source_resources",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    sourceKind: varchar("source_kind", { length: 32 }).notNull(),
    objectKey: text("object_key"),
    originalFilename: varchar("original_filename", { length: 1024 }),
    mimeType: varchar("mime_type", { length: 255 }),
    byteSize: bigint("byte_size", { mode: "number" }),
    sha256: varchar("sha256", { length: 64 }),
    createdAt: createdAt(),
  },
  (table) => [
    index("source_resources_asset_created_idx").on(
      table.assetId,
      table.createdAt,
    ),
  ],
);

export const logicalResources = pgTable(
  "logical_resources",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    resourceType: resourceType("resource_type").notNull(),
    sourceResourceId: uuid("source_resource_id"),
    createdAt: createdAt(),
  },
  (table) => [
    index("logical_resources_asset_type_idx").on(
      table.assetId,
      table.resourceType,
    ),
  ],
);

export const storageMappings = pgTable(
  "storage_mappings",
  {
    id: id(),
    logicalResourceId: uuid("logical_resource_id").notNull(),
    objectKey: text("object_key").notNull(),
    provider: storageProvider("storage_provider").notNull().default("S3"),
    purpose: storagePurpose("storage_purpose").notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    sha256: varchar("sha256", { length: 64 }).notNull(),
    validation: validationStatus("validation_status")
      .notNull()
      .default("PENDING"),
    validatedAt: timestamp("validated_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("storage_mappings_provider_object_key_uq").on(
      table.provider,
      table.objectKey,
    ),
    index("storage_mappings_resource_purpose_idx").on(
      table.logicalResourceId,
      table.purpose,
    ),
  ],
);

export const logicalTracks = pgTable(
  "logical_tracks",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    type: trackType("track_type").notNull(),
    sourceStreamIndex: integer("source_stream_index"),
    language: varchar("language", { length: 35 }),
    codec: varchar("codec", { length: 64 }),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: createdAt(),
  },
  (table) => [
    index("logical_tracks_asset_type_idx").on(table.assetId, table.type),
  ],
);

export const segments = pgTable(
  "segments",
  {
    id: id(),
    jobId: uuid("job_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    segmentIndex: integer("segment_index").notNull(),
    startMs: bigint("start_ms", { mode: "number" }).notNull(),
    endMs: bigint("end_ms", { mode: "number" }).notNull(),
    status: segmentStatus("status").notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("segments_job_segment_idx_uq").on(
      table.jobId,
      table.segmentIndex,
    ),
    index("segments_job_status_index_idx").on(
      table.jobId,
      table.status,
      table.segmentIndex,
    ),
    check("segments_time_range_ck", sql`${table.endMs} > ${table.startMs}`),
    check("segments_attempts_nonnegative_ck", sql`${table.attempts} >= 0`),
  ],
);

export const segmentTracks = pgTable(
  "segment_tracks",
  {
    id: id(),
    segmentId: uuid("segment_id").notNull(),
    logicalTrackId: uuid("logical_track_id").notNull(),
    status: artifactStatus("status").notNull().default("PENDING"),
    objectKey: text("object_key"),
    byteSize: bigint("byte_size", { mode: "number" }),
    sha256: varchar("sha256", { length: 64 }),
    validation: validationStatus("validation_status")
      .notNull()
      .default("PENDING"),
    validatedAt: timestamp("validated_at", {
      withTimezone: true,
      mode: "date",
    }),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("segment_tracks_segment_track_uq").on(
      table.segmentId,
      table.logicalTrackId,
    ),
  ],
);

export const trackArtifacts = pgTable(
  "track_artifacts",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    logicalTrackId: uuid("logical_track_id").notNull(),
    status: artifactStatus("status").notNull().default("PENDING"),
    objectKey: text("object_key"),
    byteSize: bigint("byte_size", { mode: "number" }),
    sha256: varchar("sha256", { length: 64 }),
    segmentOrder: jsonb("segment_order")
      .$type<string[]>()
      .notNull()
      .default([]),
    archiveMappingId: uuid("archive_mapping_id"),
    validation: validationStatus("validation_status")
      .notNull()
      .default("PENDING"),
    validatedAt: timestamp("validated_at", {
      withTimezone: true,
      mode: "date",
    }),
    reusable: boolean("reusable").notNull().default(false),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("track_artifacts_asset_track_idx").on(
      table.assetId,
      table.logicalTrackId,
    ),
  ],
);

export const packagingPlans = pgTable(
  "packaging_plans",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    stage: packagingStage("stage").notNull(),
    inputTrackIds: jsonb("input_track_ids").$type<string[]>().notNull(),
    outputConfig: jsonb("output_config")
      .$type<Record<string, unknown>>()
      .notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("packaging_plans_asset_stage_idx").on(table.assetId, table.stage),
  ],
);

export const packagingExecutions = pgTable(
  "packaging_executions",
  {
    id: id(),
    packagingPlanId: uuid("packaging_plan_id").notNull(),
    status: packagingStatus("status").notNull().default("PENDING"),
    attempt: integer("attempt").notNull().default(0),
    failureReason: text("failure_reason"),
    outputMappings: jsonb("output_mappings")
      .$type<string[]>()
      .notNull()
      .default([]),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: createdAt(),
  },
  (table) => [
    index("packaging_executions_plan_status_idx").on(
      table.packagingPlanId,
      table.status,
    ),
  ],
);

export const subtitles = pgTable(
  "subtitles",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    sourceType: subtitleSourceType("source_type").notNull(),
    sourceResourceId: uuid("source_resource_id"),
    sourceVideoResourceId: uuid("source_video_resource_id"),
    embeddedStreamIndex: integer("embedded_stream_index"),
    sourceCodec: varchar("source_codec", { length: 64 }),
    language: varchar("language", { length: 35 }),
    isDefault: boolean("is_default").notNull().default(false),
    status: subtitleStatus("status").notNull().default("PENDING"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("subtitles_asset_language_idx").on(table.assetId, table.language),
    check(
      "subtitles_source_reference_ck",
      sql`(${table.sourceType} = 'UPLOAD' AND ${table.sourceResourceId} IS NOT NULL AND ${table.sourceVideoResourceId} IS NULL AND ${table.embeddedStreamIndex} IS NULL) OR (${table.sourceType} = 'EMBEDDED' AND ${table.sourceResourceId} IS NULL AND ${table.sourceVideoResourceId} IS NOT NULL AND ${table.embeddedStreamIndex} IS NOT NULL)`,
    ),
  ],
);

export const visualTasks = pgTable(
  "visual_tasks",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    taskType: varchar("task_type", { length: 32 }).notNull(),
    status: visualTaskStatus("status").notNull().default("PENDING"),
    resultLogicalResourceIds: jsonb("result_logical_resource_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("visual_tasks_asset_status_idx").on(table.assetId, table.status),
  ],
);

export const playbackTickets = pgTable(
  "playback_tickets",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    tokenDigest: varchar("token_digest", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("playback_tickets_token_digest_uq").on(table.tokenDigest),
    index("playback_tickets_expires_at_idx").on(table.expiresAt),
  ],
);

export const mobileHandoffTickets = pgTable(
  "mobile_handoff_tickets",
  {
    id: id(),
    tokenDigest: varchar("token_digest", { length: 64 }).notNull(),
    status: ticketStatus("status").notNull().default("ACTIVE"),
    claimedAssetId: uuid("claimed_asset_id"),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("mobile_handoff_tickets_token_digest_uq").on(table.tokenDigest),
    index("mobile_handoff_tickets_expiry_idx").on(
      table.status,
      table.expiresAt,
    ),
  ],
);

export const uploadSessions = pgTable(
  "upload_sessions",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    sourceResourceId: uuid("source_resource_id").notNull(),
    objectKey: text("object_key").notNull(),
    providerUploadId: text("provider_upload_id").notNull(),
    status: uploadSessionStatus("status").notNull().default("ACTIVE"),
    partSizeBytes: bigint("part_size_bytes", { mode: "number" }).notNull(),
    expectedByteSize: bigint("expected_byte_size", {
      mode: "number",
    }).notNull(),
    expectedPartCount: integer("expected_part_count").notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    abortedAt: timestamp("aborted_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("upload_sessions_provider_upload_id_uq").on(
      table.providerUploadId,
    ),
    index("upload_sessions_asset_status_created_idx").on(
      table.assetId,
      table.status,
      table.createdAt,
    ),
    index("upload_sessions_status_expires_idx").on(
      table.status,
      table.expiresAt,
    ),
    check(
      "upload_sessions_part_size_positive_ck",
      sql.raw('"upload_sessions"."part_size_bytes" > 0'),
    ),
    check(
      "upload_sessions_expected_size_positive_ck",
      sql.raw('"upload_sessions"."expected_byte_size" > 0'),
    ),
    check(
      "upload_sessions_expected_parts_positive_ck",
      sql.raw('"upload_sessions"."expected_part_count" > 0'),
    ),
  ],
);

export const assetShareLinks = pgTable(
  "asset_share_links",
  {
    id: id(),
    assetId: uuid("asset_id").notNull(),
    tokenDigest: varchar("token_digest", { length: 64 }).notNull(),
    maxViews: integer("max_views").notNull(),
    viewCount: integer("view_count").notNull().default(0),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("asset_share_links_token_digest_uq").on(table.tokenDigest),
    index("asset_share_links_asset_expiry_idx").on(
      table.assetId,
      table.expiresAt,
    ),
    check(
      "asset_share_links_max_views_positive_ck",
      sql.raw('"asset_share_links"."max_views" > 0'),
    ),
    check(
      "asset_share_links_view_count_range_ck",
      sql.raw(
        '"asset_share_links"."view_count" >= 0 AND "asset_share_links"."view_count" <= "asset_share_links"."max_views"',
      ),
    ),
  ],
);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: id(),
    aggregateId: uuid("aggregate_id").notNull(),
    eventType: varchar("event_type", { length: 128 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: outboxStatus("status").notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    leaseToken: uuid("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    lastErrorCode: varchar("last_error_code", { length: 128 }),
    lastErrorAt: timestamp("last_error_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: createdAt(),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    index("outbox_events_status_next_created_idx").on(
      table.status,
      table.nextAttemptAt,
      table.createdAt,
    ),
    check(
      "outbox_events_attempts_nonnegative_ck",
      sql.raw('"outbox_events"."attempts" >= 0'),
    ),
    check(
      "outbox_events_lease_consistency_ck",
      sql.raw(
        '("outbox_events"."status" = \'PROCESSING\' AND "outbox_events"."lease_token" IS NOT NULL AND "outbox_events"."lease_expires_at" IS NOT NULL) OR ("outbox_events"."status" <> \'PROCESSING\' AND "outbox_events"."lease_token" IS NULL AND "outbox_events"."lease_expires_at" IS NULL)',
      ),
    ),
  ],
);

export const outboxHistoryArchive = pgTable(
  "outbox_history_archive",
  {
    id: id(),
    aggregateId: uuid("aggregate_id").notNull(),
    eventType: varchar("event_type", { length: 128 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    originalCreatedAt: timestamp("original_created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    archivedAt: createdAt("archived_at"),
  },
  (table) => [
    index("outbox_history_archive_aggregate_idx").on(table.aggregateId),
  ],
);
