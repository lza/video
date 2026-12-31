import { afterAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { v7 as uuidv7 } from "uuid";

const url = process.env.DATABASE_POOL_URL;
if (!url) {
  throw new Error("DATABASE_POOL_URL is required for database integration tests");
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
      "media_assets", "source_resources", "logical_resources",
      "storage_mappings", "logical_tracks", "segments", "segment_tracks",
      "track_artifacts", "packaging_plans", "packaging_executions",
      "subtitles", "visual_tasks", "playback_tickets",
      "mobile_handoff_tickets", "asset_share_links", "outbox_events",
      "outbox_history_archive", "asset_audit_log_identity", "asset_audit_logs",
    ];
    const tables = await sql<{ table_name: string }[]>`SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()`;
    const names = new Set(tables.map((row) => row.table_name));
    for (const table of expectedTables) {
      expect(names.has(table), `missing table ${table}`).toBe(true);
    }

    const identityColumns = await sql<{ column_name: string }[]>`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'asset_audit_log_identity'`;
    expect(identityColumns.map((row) => row.column_name)).toContain("registered_at");
    expect(identityColumns.map((row) => row.column_name)).not.toContain("created_at");

    const archiveColumns = await sql<{ column_name: string }[]>`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'outbox_history_archive'`;
    expect(archiveColumns.map((row) => row.column_name)).toContain("archived_at");
  });

  it("routes audit rows and registers global IDs in the same transaction", async () => {
    const auditId = uuidv7();
    const assetId = uuidv7();
    await expect(
      sql.begin(async (tx) => {
        const rows = await tx`INSERT INTO asset_audit_logs
          (id, created_at, asset_id, action, actor_type, entry_hash)
          VALUES
          (${auditId}, '2027-02-01T00:00:00Z', ${assetId}, 'TEST', 'SYSTEM', 'a')
          RETURNING tableoid::regclass::text AS partition_name`;
        expect(rows[0]?.partition_name).toBe("asset_audit_logs_y2027q1");

        const registry = await tx`SELECT id FROM asset_audit_log_identity WHERE id = ${auditId}`;
        expect(registry).toHaveLength(1);

        const defaultRows = await tx`INSERT INTO asset_audit_logs
          (id, created_at, asset_id, action, actor_type, entry_hash)
          VALUES
          (${uuidv7()}, '2030-02-01T00:00:00Z', ${assetId}, 'TEST', 'SYSTEM', 'b')
          RETURNING tableoid::regclass::text AS partition_name`;
        expect(defaultRows[0]?.partition_name).toBe("asset_audit_logs_default");
        throw new Error("ROLLBACK_TEST");
      }),
    ).rejects.toThrow("ROLLBACK_TEST");
  });

  it("enforces audit ID uniqueness across different partition keys", async () => {
    const auditId = uuidv7();
    const assetId = uuidv7();
    await expect(
      sql.begin(async (tx) => {
        await tx`INSERT INTO asset_audit_logs
          (id, created_at, asset_id, action, actor_type, entry_hash)
          VALUES
          (${auditId}, '2027-02-01T00:00:00Z', ${assetId}, 'TEST', 'SYSTEM', 'a')`;
        await expect(
          tx`INSERT INTO asset_audit_logs
            (id, created_at, asset_id, action, actor_type, entry_hash)
            VALUES
            (${auditId}, '2027-05-01T00:00:00Z', ${assetId}, 'TEST', 'SYSTEM', 'b')`,
        ).rejects.toThrow();
        throw new Error("ROLLBACK_TEST");
      }),
    ).rejects.toThrow("ROLLBACK_TEST");
    const registryAfterRollback = await sql<{ count: number }[]>`SELECT count(*)::int AS count
      FROM asset_audit_log_identity WHERE id = ${auditId}`;
    expect(registryAfterRollback[0]?.count).toBe(0);
  });

  it("blocks physical deletion of assets and mutation of audit rows", async () => {
    const assetId = uuidv7();
    const requestId = uuidv7();
    await expect(
      sql.begin(async (tx) => {
        await tx`INSERT INTO media_assets
          (id, client_request_id, original_filename, mime_type, byte_size)
          VALUES
          (${assetId}, ${requestId}, 'fixture.mp4', 'video/mp4', 1024)`;
        await expect(tx`DELETE FROM media_assets WHERE id = ${assetId}`).rejects.toThrow(
          "SECURITY_VIOLATION",
        );
        throw new Error("ROLLBACK_TEST");
      }),
    ).rejects.toThrow("ROLLBACK_TEST");

    const auditId = uuidv7();
    const auditAssetId = uuidv7();
    await expect(
      sql.begin(async (tx) => {
        await tx`INSERT INTO asset_audit_logs
          (id, created_at, asset_id, action, actor_type, entry_hash)
          VALUES
          (${auditId}, '2027-03-01T00:00:00Z', ${auditAssetId}, 'TEST', 'SYSTEM', 'a')`;
        await expect(
          tx`UPDATE asset_audit_logs SET action = 'MUTATED' WHERE id = ${auditId}`,
        ).rejects.toThrow("SECURITY_VIOLATION");
        throw new Error("ROLLBACK_TEST");
      }),
    ).rejects.toThrow("ROLLBACK_TEST");
  });

  it("prevents mutation of the audit identity registry", async () => {
    const auditId = uuidv7();
    const assetId = uuidv7();
    await expect(
      sql.begin(async (tx) => {
        await tx`INSERT INTO asset_audit_logs
          (id, created_at, asset_id, action, actor_type, entry_hash)
          VALUES
          (${auditId}, '2027-03-02T00:00:00Z', ${assetId}, 'TEST', 'SYSTEM', 'a')`;
        await expect(
          tx`UPDATE asset_audit_log_identity SET registered_at = now() WHERE id = ${auditId}`,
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
        expect(JSON.stringify(plan)).toContain("media_assets_status_created_id_idx");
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
      "asset_audit_logs_asset_created_idx",
    ]) {
      expect(names.has(name)).toBe(true);
    }
  });
});

afterAll(async () => {
  await sql.end();
});
