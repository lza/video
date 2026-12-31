import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const migrationDirectory = new URL("../packages/db/drizzle/", import.meta.url);
const entries = (await readdir(migrationDirectory)).filter(
  (name) => name.startsWith("0000_") && name.endsWith(".sql"),
);
if (entries.length !== 1) {
  throw new Error(`Expected exactly one WP-02 baseline migration, found ${entries.length}`);
}

const migrationPath = join(migrationDirectory.pathname, entries[0]);
let migration = await readFile(migrationPath, "utf8");

const auditTableStart = migration.indexOf('CREATE TABLE "asset_audit_logs"');
if (auditTableStart < 0) {
  throw new Error("Drizzle baseline is missing asset_audit_logs");
}

const auditTableEnd = migration.indexOf("\n);", auditTableStart);
if (auditTableEnd < 0) {
  throw new Error("Could not locate the end of asset_audit_logs DDL");
}
const auditTable = migration.slice(auditTableStart, auditTableEnd + 3);
if (!auditTable.includes('PARTITION BY RANGE ("created_at")')) {
  migration =
    migration.slice(0, auditTableEnd) +
    ') PARTITION BY RANGE ("created_at");' +
    migration.slice(auditTableEnd + 3);
}

if (!migration.startsWith("SET lock_timeout = '3s';")) {
  migration = "SET lock_timeout = '3s';\n\n--> statement-breakpoint\n" + migration;
}

if (!migration.includes("register_asset_audit_log_identity")) {
  migration += `

--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;

--> statement-breakpoint
CREATE TABLE "asset_audit_logs_default" PARTITION OF "asset_audit_logs" DEFAULT;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION ensure_asset_audit_log_partitions(
  p_reference timestamptz DEFAULT now(),
  p_quarters integer DEFAULT 3
)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  v_start timestamptz;
  v_end timestamptz;
  v_partition_name text;
  v_year integer;
  v_quarter integer;
  v_index integer;
BEGIN
  IF p_quarters < 1 OR p_quarters > 8 THEN
    RAISE EXCEPTION 'p_quarters must be between 1 and 8';
  END IF;

  PERFORM pg_advisory_xact_lock(900002);
  v_start := date_trunc('quarter', p_reference AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

  FOR v_index IN 1..p_quarters LOOP
    v_end := ((v_start AT TIME ZONE 'UTC') + interval '3 months') AT TIME ZONE 'UTC';
    v_year := extract(year FROM (v_start AT TIME ZONE 'UTC'))::integer;
    v_quarter := extract(quarter FROM (v_start AT TIME ZONE 'UTC'))::integer;
    v_partition_name := format('asset_audit_logs_y%sq%s', v_year, v_quarter);

    IF to_regclass(v_partition_name) IS NULL THEN
      IF EXISTS (
        SELECT 1
        FROM asset_audit_logs_default
        WHERE created_at >= v_start AND created_at < v_end
      ) THEN
        RAISE EXCEPTION
          'DEFAULT audit partition contains rows for %, reconcile rows before attaching partition',
          v_partition_name;
      END IF;

      EXECUTE format(
        'CREATE TABLE %I PARTITION OF asset_audit_logs FOR VALUES FROM (%L) TO (%L)',
        v_partition_name,
        v_start,
        v_end
      );
    ELSIF NOT EXISTS (
      SELECT 1
      FROM pg_inherits
      WHERE inhrelid = to_regclass(v_partition_name)
        AND inhparent = 'asset_audit_logs'::regclass
    ) THEN
      RAISE EXCEPTION 'Relation % exists but is not attached to asset_audit_logs', v_partition_name;
    END IF;

    v_start := v_end;
  END LOOP;
END;
$function$;

--> statement-breakpoint
SELECT ensure_asset_audit_log_partitions(now(), 3);

--> statement-breakpoint
CREATE OR REPLACE FUNCTION register_asset_audit_log_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO asset_audit_log_identity (id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;

--> statement-breakpoint
CREATE TRIGGER trg_register_asset_audit_log_identity
  BEFORE INSERT ON asset_audit_logs
  FOR EACH ROW EXECUTE FUNCTION register_asset_audit_log_identity();

--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_asset_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SECURITY_VIOLATION: asset_audit_logs is append-only';
END;
$$;

--> statement-breakpoint
CREATE TRIGGER trg_prevent_asset_audit_log_mutation
  BEFORE UPDATE OR DELETE ON asset_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_asset_audit_log_mutation();

--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_asset_audit_identity_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SECURITY_VIOLATION: asset_audit_log_identity is immutable';
END;
$$;

--> statement-breakpoint
CREATE TRIGGER trg_prevent_asset_audit_identity_mutation
  BEFORE UPDATE OR DELETE ON asset_audit_log_identity
  FOR EACH ROW EXECUTE FUNCTION prevent_asset_audit_identity_mutation();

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
`;
}

if (!migration.endsWith("RESET lock_timeout;\n")) {
  migration += "\n--> statement-breakpoint\nRESET lock_timeout;\n";
}

await writeFile(migrationPath, migration);
console.log(`Patched PostgreSQL kernel DDL into ${entries[0]}`);
