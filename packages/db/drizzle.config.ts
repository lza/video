import { defineConfig } from "drizzle-kit";

const databaseUrl = process.env["DATABASE_MIGRATION_URL"];

if (!databaseUrl) {
  throw new Error("DATABASE_MIGRATION_URL is required for Drizzle migrations");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});
