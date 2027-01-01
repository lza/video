import postgres, { type Sql } from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { z } from "zod";
import * as schema from "./schema";

const databaseEnvironmentSchema = z.object({
  DATABASE_POOL_URL: z
    .url()
    .refine(
      (value) =>
        value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_POOL_URL must use PostgreSQL",
    ),
  DATABASE_READ_POOL_URL: z
    .url()
    .refine(
      (value) =>
        value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_READ_POOL_URL must use PostgreSQL",
    )
    .optional(),
});

const environment = databaseEnvironmentSchema.parse({
  DATABASE_POOL_URL: process.env["DATABASE_POOL_URL"],
  DATABASE_READ_POOL_URL: process.env["DATABASE_READ_POOL_URL"],
});

function createClient(url: string): Sql {
  return postgres(url, {
    max: 1,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
  });
}

export const writeSql = createClient(environment.DATABASE_POOL_URL);
export const readSql = createClient(
  environment.DATABASE_READ_POOL_URL ?? environment.DATABASE_POOL_URL,
);
export const dbWrite = drizzle(writeSql, { schema });
export const dbRead = drizzle(readSql, { schema });

export async function closeDatabase(): Promise<void> {
  await Promise.all([writeSql.end(), readSql.end()]);
}

export * from "./schema";
export * from "./validation";
