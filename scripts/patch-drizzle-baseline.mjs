import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const migrationDirectory = new URL("../packages/db/drizzle/", import.meta.url);
const journal = JSON.parse(await readFile(new URL("meta/_journal.json", migrationDirectory), "utf8"));
const entries = journal.entries.filter((entry) => entry.tag.startsWith("0000_"));
if (entries.length !== 1) throw new Error(`Expected exactly one baseline migration, found ${entries.length}`);
const migrationPath = join(migrationDirectory.pathname, `${entries[0].tag}.sql`);
let migration = await readFile(migrationPath, "utf8");
if (!migration.startsWith("SET lock_timeout = '3s';")) migration = "SET lock_timeout = '3s';\n\n--> statement-breakpoint\n" + migration;
const kernelDdl = `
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
`;
if (!migration.includes("trg_prevent_media_asset_delete")) migration += kernelDdl;
if (!migration.endsWith("RESET lock_timeout;\n")) migration += "\n--> statement-breakpoint\nRESET lock_timeout;\n";
await writeFile(migrationPath, migration);
console.log(`Patched non-audit PostgreSQL kernel DDL into ${entries[0].tag}.sql`);
