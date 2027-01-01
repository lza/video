import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";

const migrationDirectory = fileURLToPath(
  new URL("../packages/db/drizzle/", import.meta.url),
);
const journalPath = join(migrationDirectory, "meta", "_journal.json");
const journal = JSON.parse(await readFile(journalPath, "utf8"));
const entries = journal.entries.filter((entry) =>
  entry.tag.startsWith("0000_"),
);

if (entries.length !== 1) {
  throw new Error(
    `Expected exactly one baseline migration, found ${entries.length}`,
  );
}

const migrationPath = join(migrationDirectory, `${entries[0].tag}.sql`);
let migration = await readFile(migrationPath, "utf8");

if (!migration.startsWith("SET lock_timeout = '3s';")) {
  migration =
    "SET lock_timeout = '3s';\n\n--> statement-breakpoint\n" + migration;
}

const kernelStatements = [
  {
    marker: "CREATE EXTENSION IF NOT EXISTS pg_trgm;",
    sql: `--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
`,
  },
  {
    marker: "CREATE OR REPLACE FUNCTION prevent_media_asset_delete()",
    sql: `--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_media_asset_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SECURITY_VIOLATION: media_assets rows cannot be physically deleted';
END;
$$;
`,
  },
  {
    marker: "CREATE TRIGGER trg_prevent_media_asset_delete",
    sql: `--> statement-breakpoint
CREATE TRIGGER trg_prevent_media_asset_delete
  BEFORE DELETE ON media_assets
  FOR EACH ROW EXECUTE FUNCTION prevent_media_asset_delete();
`,
  },
];

for (const statement of kernelStatements) {
  if (!migration.includes(statement.marker)) {
    migration += `\n${statement.sql}`;
  }
}

if (!migration.endsWith("RESET lock_timeout;\n")) {
  migration += "\n--> statement-breakpoint\nRESET lock_timeout;\n";
}

await writeFile(migrationPath, migration);
