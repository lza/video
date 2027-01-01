SET lock_timeout = '3s';

--> statement-breakpoint
CREATE TYPE "public"."artifact_status" AS ENUM('PENDING', 'MERGING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."asset_status" AS ENUM('UPLOADING', 'ABORTED', 'TRANSCODING', 'FAILED', 'REVIEW_READY', 'PUBLISHING', 'PUBLISHED');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."packaging_stage" AS ENUM('P0', 'P1');--> statement-breakpoint
CREATE TYPE "public"."packaging_status" AS ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."resource_type" AS ENUM('VIDEO_SOURCE', 'AUDIO_SOURCE', 'SUBTITLE_SOURCE', 'VIDEO_MANIFEST', 'AUDIO_TRACK', 'SUBTITLE', 'VISUAL', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."segment_status" AS ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."storage_provider" AS ENUM('S3');--> statement-breakpoint
CREATE TYPE "public"."storage_purpose" AS ENUM('SOURCE', 'REVIEW', 'ARCHIVE', 'PUBLIC', 'VISUAL');--> statement-breakpoint
CREATE TYPE "public"."subtitle_source_type" AS ENUM('UPLOAD', 'EMBEDDED');--> statement-breakpoint
CREATE TYPE "public"."subtitle_status" AS ENUM('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('ACTIVE', 'CLAIMED', 'CONSUMED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."track_type" AS ENUM('VIDEO', 'AUDIO');--> statement-breakpoint
CREATE TYPE "public"."validation_status" AS ENUM('PENDING', 'VALID', 'INVALID');--> statement-breakpoint
CREATE TYPE "public"."visual_task_status" AS ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TABLE "asset_share_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"token_digest" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "logical_resources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"resource_type" "resource_type" NOT NULL,
	"source_resource_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "logical_tracks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"track_type" "track_type" NOT NULL,
	"source_stream_index" integer,
	"language" varchar(35),
	"codec" varchar(64),
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_request_id" uuid NOT NULL,
	"status" "asset_status" DEFAULT 'UPLOADING' NOT NULL,
	"original_filename" varchar(1024) NOT NULL,
	"mime_type" varchar(255) NOT NULL,
	"byte_size" bigint NOT NULL,
	"source_sha256" varchar(64),
	"duration_ms" bigint,
	"progress_percent" integer DEFAULT 0 NOT NULL,
	"failure_stage" varchar(64),
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "media_assets_byte_size_positive_ck" CHECK ("media_assets"."byte_size" > 0),
	CONSTRAINT "media_assets_progress_range_ck" CHECK ("media_assets"."progress_percent" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "mobile_handoff_tickets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_digest" varchar(64) NOT NULL,
	"status" "ticket_status" DEFAULT 'ACTIVE' NOT NULL,
	"claimed_asset_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"event_type" varchar(128) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "outbox_history_archive" (
	"id" uuid PRIMARY KEY NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"event_type" varchar(128) NOT NULL,
	"payload" jsonb NOT NULL,
	"original_created_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "packaging_executions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"packaging_plan_id" uuid NOT NULL,
	"status" "packaging_status" DEFAULT 'PENDING' NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"failure_reason" text,
	"output_mappings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "packaging_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"stage" "packaging_stage" NOT NULL,
	"input_track_ids" jsonb NOT NULL,
	"output_config" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playback_tickets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"token_digest" varchar(64) NOT NULL,
	"status" "ticket_status" DEFAULT 'ACTIVE' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "segment_tracks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"segment_id" uuid NOT NULL,
	"logical_track_id" uuid NOT NULL,
	"status" "artifact_status" DEFAULT 'PENDING' NOT NULL,
	"object_key" text,
	"byte_size" bigint,
	"sha256" varchar(64),
	"validation_status" "validation_status" DEFAULT 'PENDING' NOT NULL,
	"validated_at" timestamp with time zone,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "segments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"segment_index" integer NOT NULL,
	"start_ms" bigint NOT NULL,
	"end_ms" bigint NOT NULL,
	"status" "segment_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "segments_time_range_ck" CHECK ("segments"."end_ms" > "segments"."start_ms"),
	CONSTRAINT "segments_attempts_nonnegative_ck" CHECK ("segments"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "source_resources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"source_kind" varchar(32) NOT NULL,
	"object_key" text,
	"original_filename" varchar(1024),
	"mime_type" varchar(255),
	"byte_size" bigint,
	"sha256" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_mappings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"logical_resource_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"storage_provider" "storage_provider" DEFAULT 'S3' NOT NULL,
	"storage_purpose" "storage_purpose" NOT NULL,
	"byte_size" bigint NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"validation_status" "validation_status" DEFAULT 'PENDING' NOT NULL,
	"validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subtitles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"source_type" "subtitle_source_type" NOT NULL,
	"source_resource_id" uuid,
	"source_video_resource_id" uuid,
	"embedded_stream_index" integer,
	"source_codec" varchar(64),
	"language" varchar(35),
	"is_default" boolean DEFAULT false NOT NULL,
	"status" "subtitle_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subtitles_source_reference_ck" CHECK (("subtitles"."source_type" = 'UPLOAD' AND "subtitles"."source_resource_id" IS NOT NULL AND "subtitles"."source_video_resource_id" IS NULL AND "subtitles"."embedded_stream_index" IS NULL) OR ("subtitles"."source_type" = 'EMBEDDED' AND "subtitles"."source_resource_id" IS NULL AND "subtitles"."source_video_resource_id" IS NOT NULL AND "subtitles"."embedded_stream_index" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "track_artifacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"logical_track_id" uuid NOT NULL,
	"status" "artifact_status" DEFAULT 'PENDING' NOT NULL,
	"object_key" text,
	"byte_size" bigint,
	"sha256" varchar(64),
	"segment_order" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"archive_mapping_id" uuid,
	"validation_status" "validation_status" DEFAULT 'PENDING' NOT NULL,
	"validated_at" timestamp with time zone,
	"reusable" boolean DEFAULT false NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visual_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"asset_id" uuid NOT NULL,
	"task_type" varchar(32) NOT NULL,
	"status" "visual_task_status" DEFAULT 'PENDING' NOT NULL,
	"result_logical_resource_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "asset_share_links_token_digest_uq" ON "asset_share_links" USING btree ("token_digest");--> statement-breakpoint
CREATE INDEX "asset_share_links_asset_expiry_idx" ON "asset_share_links" USING btree ("asset_id","expires_at");--> statement-breakpoint
CREATE INDEX "logical_resources_asset_type_idx" ON "logical_resources" USING btree ("asset_id","resource_type");--> statement-breakpoint
CREATE INDEX "logical_tracks_asset_type_idx" ON "logical_tracks" USING btree ("asset_id","track_type");--> statement-breakpoint
CREATE UNIQUE INDEX "media_assets_client_request_id_uq" ON "media_assets" USING btree ("client_request_id");--> statement-breakpoint
CREATE INDEX "media_assets_status_created_id_idx" ON "media_assets" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "mobile_handoff_tickets_token_digest_uq" ON "mobile_handoff_tickets" USING btree ("token_digest");--> statement-breakpoint
CREATE INDEX "mobile_handoff_tickets_expiry_idx" ON "mobile_handoff_tickets" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "outbox_events_status_next_created_idx" ON "outbox_events" USING btree ("status","next_attempt_at","created_at");--> statement-breakpoint
CREATE INDEX "outbox_history_archive_aggregate_idx" ON "outbox_history_archive" USING btree ("aggregate_id");--> statement-breakpoint
CREATE INDEX "packaging_executions_plan_status_idx" ON "packaging_executions" USING btree ("packaging_plan_id","status");--> statement-breakpoint
CREATE INDEX "packaging_plans_asset_stage_idx" ON "packaging_plans" USING btree ("asset_id","stage");--> statement-breakpoint
CREATE UNIQUE INDEX "playback_tickets_token_digest_uq" ON "playback_tickets" USING btree ("token_digest");--> statement-breakpoint
CREATE INDEX "playback_tickets_expiry_idx" ON "playback_tickets" USING btree ("status","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "segment_tracks_segment_track_uq" ON "segment_tracks" USING btree ("segment_id","logical_track_id");--> statement-breakpoint
CREATE UNIQUE INDEX "segments_job_segment_idx_uq" ON "segments" USING btree ("job_id","segment_index");--> statement-breakpoint
CREATE INDEX "segments_job_status_index_idx" ON "segments" USING btree ("job_id","status","segment_index");--> statement-breakpoint
CREATE INDEX "source_resources_asset_created_idx" ON "source_resources" USING btree ("asset_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "storage_mappings_provider_object_key_uq" ON "storage_mappings" USING btree ("storage_provider","object_key");--> statement-breakpoint
CREATE INDEX "storage_mappings_resource_purpose_idx" ON "storage_mappings" USING btree ("logical_resource_id","storage_purpose");--> statement-breakpoint
CREATE INDEX "subtitles_asset_language_idx" ON "subtitles" USING btree ("asset_id","language");--> statement-breakpoint
CREATE INDEX "track_artifacts_asset_track_idx" ON "track_artifacts" USING btree ("asset_id","logical_track_id");--> statement-breakpoint
CREATE INDEX "visual_tasks_asset_status_idx" ON "visual_tasks" USING btree ("asset_id","status");
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_media_asset_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SECURITY_VIOLATION: media_assets rows cannot be physically deleted';
END;
$$;

--> statement-breakpoint
CREATE TRIGGER trg_prevent_media_asset_delete
  BEFORE DELETE ON media_assets
  FOR EACH ROW EXECUTE FUNCTION prevent_media_asset_delete();

--> statement-breakpoint
RESET lock_timeout;
