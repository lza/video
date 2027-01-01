import { afterAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { v7 as uuidv7 } from "uuid";

const url = process.env["DATABASE_POOL_URL"];
if (!url) {
  throw new Error(
    "DATABASE_POOL_URL is required for database integration tests",
  );
}
const sql = postgres(url, { max: 1, prepare: false });

describe("PostgreSQL 16 persistence invariants", () => {
  it("creates the baseline without physical foreign keys", async () => {
    const rows = await sql<{ count: number }[]>`SELECT count(*)::int AS count
      FROM pg_constraint
      WHERE contype = 'f'
        AND connamespace = current_schema()::regnamespace`;
    expect(rows[0]?.count).toBe(0);

    const expectedTables = [
      "media_assets",
      "source_resources",
      "logical_resources",
      "storage_mappings",
      "logical_tracks",
      "segments",
      "segment_tracks",
      "track_artifacts",
      "packaging_plans",
      "packaging_executions",
      "subtitles",
      "visual_tasks",
      "playback_tickets",
      "mobile_handoff_tickets",
      "asset_share_links",
      "upload_sessions",
      "outbox_events",
      "outbox_history_archive",
    ];
    const tables = await sql<{ table_name: string }[]>`SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()`;
    const names = new Set(tables.map((row) => row.table_name));
    for (const table of expectedTables) {
      expect(names.has(table), `missing table ${table}`).toBe(true);
    }
    expect(names.has("asset_audit_logs")).toBe(false);
    expect(names.has("asset_audit_log_identity")).toBe(false);

    const extensions = await sql<{ extname: string }[]>`SELECT extname
      FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(extensions.map((row) => row.extname)).toContain("pg_trgm");

    const uploadColumns = await sql<
      { column_name: string }[]
    >`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'upload_sessions'`;
    expect(uploadColumns.map((row) => row.column_name)).toContain(
      "provider_upload_id",
    );
    expect(uploadColumns.map((row) => row.column_name)).toContain("expires_at");

    const shareColumns = await sql<{ column_name: string }[]>`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'asset_share_links'`;
    expect(shareColumns.map((row) => row.column_name)).toContain("max_views");
    expect(shareColumns.map((row) => row.column_name)).toContain("view_count");

    const playbackColumns = await sql<
      { column_name: string }[]
    >`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'playback_tickets'`;
    expect(playbackColumns.map((row) => row.column_name)).not.toContain(
      "status",
    );
    expect(playbackColumns.map((row) => row.column_name)).not.toContain(
      "consumed_at",
    );

    const outboxColumns = await sql<
      { column_name: string }[]
    >`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'outbox_events'`;
    expect(outboxColumns.map((row) => row.column_name)).toContain(
      "lease_token",
    );
    expect(outboxColumns.map((row) => row.column_name)).toContain(
      "lease_expires_at",
    );

    const archiveColumns = await sql<
      { column_name: string }[]
    >`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'outbox_history_archive'`;
    expect(archiveColumns.map((row) => row.column_name)).toContain(
      "archived_at",
    );

    const subtitleColumns = await sql<
      { column_name: string }[]
    >`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'subtitles'`;
    expect(subtitleColumns.map((row) => row.column_name)).toContain(
      "source_video_resource_id",
    );

    const trackArtifactColumns = await sql<
      { column_name: string }[]
    >`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'track_artifacts'`;
    const trackColumnNames = trackArtifactColumns.map((row) => row.column_name);
    expect(trackColumnNames).toContain("archive_mapping_id");
    expect(trackColumnNames).toContain("validation_status");
    expect(trackColumnNames).toContain("reusable");
  });

  it("blocks physical deletion of assets", async () => {
    const assetId = uuidv7();
    const requestId = uuidv7();
    await expect(
      sql.begin(async (tx) => {
        await tx`INSERT INTO media_assets
          (id, client_request_id, original_filename, mime_type, byte_size)
          VALUES
          (${assetId}, ${requestId}, 'fixture.mp4', 'video/mp4', 1024)`;
        await expect(
          tx`DELETE FROM media_assets WHERE id = ${assetId}`,
        ).rejects.toThrow("SECURITY_VIOLATION");
        throw new Error("ROLLBACK_TEST");
      }),
    ).rejects.toThrow("ROLLBACK_TEST");
  });

  it("uses the documented composite cursor index in an analyzed query", async () => {
    await expect(
      sql.begin(async (tx) => {
        await tx`SET LOCAL enable_seqscan = off`;
        const plan = await tx`EXPLAIN (ANALYZE, BUFFERS)
          SELECT id FROM media_assets
          WHERE status = 'FAILED'
          ORDER BY created_at, id
          LIMIT 10`;
        expect(JSON.stringify(plan)).toContain(
          "media_assets_status_created_id_idx",
        );
        throw new Error("ROLLBACK_TEST");
      }),
    ).rejects.toThrow("ROLLBACK_TEST");
  });

  it("creates the query indexes specified by the database design", async () => {
    const rows = await sql<{ indexname: string }[]>`SELECT indexname
      FROM pg_indexes WHERE schemaname = current_schema()`;
    const names = new Set(rows.map((row) => row.indexname));
    for (const name of [
      "media_assets_status_created_id_idx",
      "outbox_events_status_next_created_idx",
      "segments_job_status_index_idx",
      "storage_mappings_resource_purpose_idx",
    ]) {
      expect(names.has(name)).toBe(true);
    }
  });
});

afterAll(async () => {
  await sql.end();
});
