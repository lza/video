SET lock_timeout = '3s';

--> statement-breakpoint
CREATE TYPE "public"."upload_session_status" AS ENUM('ACTIVE', 'COMPLETING', 'COMPLETED', 'ABORTING', 'ABORTED', 'EXPIRED', 'FAILED');
--> statement-breakpoint
ALTER TABLE "asset_share_links"
  ADD COLUMN "max_views" integer DEFAULT 1 NOT NULL,
  ADD COLUMN "view_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "asset_share_links" ALTER COLUMN "max_views" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "asset_share_links"
  ADD CONSTRAINT "asset_share_links_max_views_positive_ck" CHECK ("asset_share_links"."max_views" > 0),
  ADD CONSTRAINT "asset_share_links_view_count_range_ck" CHECK ("asset_share_links"."view_count" >= 0 AND "asset_share_links"."view_count" <= "asset_share_links"."max_views");
--> statement-breakpoint
DROP INDEX "playback_tickets_expiry_idx";
--> statement-breakpoint
ALTER TABLE "playback_tickets" DROP COLUMN "status", DROP COLUMN "consumed_at";
--> statement-breakpoint
CREATE INDEX "playback_tickets_expires_at_idx" ON "playback_tickets" USING btree ("expires_at");
--> statement-breakpoint
ALTER TABLE "outbox_events"
  ADD COLUMN "lease_token" uuid,
  ADD COLUMN "lease_expires_at" timestamp with time zone,
  ADD COLUMN "last_error_code" varchar(128),
  ADD COLUMN "last_error_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_events_attempts_nonnegative_ck" CHECK ("outbox_events"."attempts" >= 0),
  ADD CONSTRAINT "outbox_events_lease_consistency_ck" CHECK (("outbox_events"."status" = 'PROCESSING' AND "outbox_events"."lease_token" IS NOT NULL AND "outbox_events"."lease_expires_at" IS NOT NULL) OR ("outbox_events"."status" <> 'PROCESSING' AND "outbox_events"."lease_token" IS NULL AND "outbox_events"."lease_expires_at" IS NULL));
--> statement-breakpoint
CREATE TABLE "upload_sessions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "asset_id" uuid NOT NULL,
  "source_resource_id" uuid NOT NULL,
  "object_key" text NOT NULL,
  "provider_upload_id" text NOT NULL,
  "status" "upload_session_status" DEFAULT 'ACTIVE' NOT NULL,
  "part_size_bytes" bigint NOT NULL,
  "expected_byte_size" bigint NOT NULL,
  "expected_part_count" integer NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "completed_at" timestamp with time zone,
  "aborted_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "upload_sessions_part_size_positive_ck" CHECK ("upload_sessions"."part_size_bytes" > 0),
  CONSTRAINT "upload_sessions_expected_size_positive_ck" CHECK ("upload_sessions"."expected_byte_size" > 0),
  CONSTRAINT "upload_sessions_expected_parts_positive_ck" CHECK ("upload_sessions"."expected_part_count" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "upload_sessions_provider_upload_id_uq" ON "upload_sessions" USING btree ("provider_upload_id");
--> statement-breakpoint
CREATE INDEX "upload_sessions_asset_status_created_idx" ON "upload_sessions" USING btree ("asset_id","status","created_at");
--> statement-breakpoint
CREATE INDEX "upload_sessions_status_expires_idx" ON "upload_sessions" USING btree ("status","expires_at");
--> statement-breakpoint
RESET lock_timeout;
