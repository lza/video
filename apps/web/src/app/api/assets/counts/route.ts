import { NextResponse } from "next/server";
import { readSql } from "@video/db";
import { withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

const statuses = [
  "UPLOADING",
  "ABORTED",
  "TRANSCODING",
  "FAILED",
  "REVIEW_READY",
  "PUBLISHING",
  "PUBLISHED",
] as const;

export const GET = withApiHandler(
  async () => {
    const rows = await readSql<
      { status: (typeof statuses)[number]; count: number }[]
    >`
    SELECT status, count(*)::int AS count
    FROM media_assets
    GROUP BY status
  `;
    const counts = Object.fromEntries(
      statuses.map((status) => [status, 0]),
    ) as Record<(typeof statuses)[number], number>;
    for (const row of rows) counts[row.status] = row.count;
    return NextResponse.json(
      { counts },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  { rateLimit: { limit: 600, windowMs: 60_000 } },
);
