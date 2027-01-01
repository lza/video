import { NextResponse } from "next/server";
import { readSql } from "@video/db";
import { assetListQuerySchema, uuidSchema } from "@video/shared";
import { ApiError, withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

type AssetStatus =
  | "UPLOADING"
  | "ABORTED"
  | "TRANSCODING"
  | "FAILED"
  | "REVIEW_READY"
  | "PUBLISHING"
  | "PUBLISHED";

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    );
    if (
      typeof value !== "object" ||
      value === null ||
      !("createdAt" in value) ||
      !("id" in value) ||
      typeof value.createdAt !== "string" ||
      typeof value.id !== "string" ||
      !uuidSchema.safeParse(value.id).success
    ) {
      throw new Error("invalid cursor");
    }
    const createdAt = new Date(value.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new Error("invalid date");
    return { createdAt, id: value.id };
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid pagination cursor");
  }
}

export const GET = withApiHandler(
  async (_request, context) => {
    const parsed = assetListQuerySchema.safeParse(
      Object.fromEntries(context.url.searchParams.entries()),
    );
    if (!parsed.success) {
      throw new ApiError(400, "VALIDATION_ERROR", "Invalid query parameters");
    }
    const limit = parsed.data.limit ?? 20;
    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : decodeCursor(parsed.data.cursor);
    const rows = await readSql<
      {
        id: string;
        status: AssetStatus;
        original_filename: string;
        mime_type: string;
        byte_size: string;
        duration_ms: string | null;
        progress_percent: number;
        failure_stage: string | null;
        created_at: Date;
        updated_at: Date;
        published_at: Date | null;
      }[]
    >`
    SELECT id, status, original_filename, mime_type, byte_size,
           duration_ms, progress_percent, failure_stage, created_at,
           updated_at, published_at
    FROM media_assets
    WHERE (${parsed.data.status ?? null}::asset_status IS NULL OR status = ${parsed.data.status ?? null}::asset_status)
      AND (${parsed.data.query ?? null}::text IS NULL OR original_filename ILIKE '%' || ${parsed.data.query ?? null} || '%')
      AND (
        ${cursor?.createdAt ?? null}::timestamptz IS NULL OR
        (created_at, id) < (${cursor?.createdAt ?? null}::timestamptz, ${cursor?.id ?? null}::uuid)
      )
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit + 1}
  `;
    const hasMore = rows.length > limit;
    const selected = rows.slice(0, limit);
    const items = selected.map((row) => ({
      id: row.id,
      status: row.status,
      originalFilename: row.original_filename,
      mimeType: row.mime_type,
      byteSize: Number(row.byte_size),
      durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
      progressPercent: row.progress_percent,
      failureStage: row.failure_stage,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      publishedAt: row.published_at?.toISOString() ?? null,
      videoTracks: [],
      audioTracks: [],
      subtitleTracks: [],
      sprites: [],
    }));
    const last = selected.at(-1);
    const nextCursor =
      hasMore && last !== undefined
        ? Buffer.from(
            JSON.stringify({
              createdAt: last.created_at.toISOString(),
              id: last.id,
            }),
          ).toString("base64url")
        : null;
    return NextResponse.json(
      { items, nextCursor },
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
