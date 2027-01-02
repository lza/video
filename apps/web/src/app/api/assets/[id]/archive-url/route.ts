import { NextResponse } from "next/server";
import { readSql, writeSql } from "@video/db";
import { z } from "zod";
import { uuidSchema } from "@video/shared";
import { ApiError, parseUuidPath, withApiHandler } from "@/server/api";
import { storagePort } from "@/server/storage-runtime";

export const dynamic = "force-dynamic";

const querySchema = z.object({ trackId: uuidSchema });

export const POST = withApiHandler(
  async (_request, context) => {
    const assetId = parseUuidPath(
      context.url.pathname.split("/").at(-2),
      "Asset ID",
    );
    const parsed = querySchema.safeParse(
      Object.fromEntries(context.url.searchParams.entries()),
    );
    if (!parsed.success)
      throw new ApiError(400, "VALIDATION_ERROR", "trackId is required");
    const rows = await readSql<{ object_key: string; status: string }[]>`
    SELECT sm.object_key, a.status
    FROM track_artifacts ta
    JOIN logical_tracks lt
      ON lt.id = ta.logical_track_id AND lt.asset_id = ta.asset_id
    JOIN storage_mappings sm ON sm.id = ta.archive_mapping_id
    JOIN media_assets a ON a.id = ta.asset_id
    WHERE ta.asset_id = ${assetId}::uuid
      AND ta.logical_track_id = ${parsed.data.trackId}::uuid
      AND sm.storage_purpose = 'ARCHIVE'
      AND sm.validation_status = 'VALID'
    LIMIT 1
  `;
    const row = rows[0];
    if (row === undefined || row.object_key === null)
      throw new ApiError(404, "NOT_FOUND", "Archive track not found");
    if (row.status === "PUBLISHED")
      throw new ApiError(
        409,
        "CONFLICT",
        "Archive resource is no longer available",
      );
    let url: string;
    try {
      url = await storagePort.signArchiveRead({
        objectKey: row.object_key,
        expiresInSeconds: 60,
      });
    } catch {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Archive storage is unavailable",
      );
    }
    await writeSql.begin(async (tx) => {
      const currentAsset = await tx<{ status: string }[]>`
        SELECT status FROM media_assets
        WHERE id = ${assetId}::uuid
        FOR SHARE
      `;
      if (currentAsset[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Asset not found");
      if (currentAsset[0].status === "PUBLISHED") {
        throw new ApiError(
          409,
          "CONFLICT",
          "Archive resource is no longer available",
        );
      }
      const currentMapping = await tx<{ id: string }[]>`
        SELECT sm.id
        FROM track_artifacts ta
        JOIN logical_tracks lt
          ON lt.id = ta.logical_track_id AND lt.asset_id = ta.asset_id
        JOIN storage_mappings sm ON sm.id = ta.archive_mapping_id
        WHERE ta.asset_id = ${assetId}::uuid
          AND ta.logical_track_id = ${parsed.data.trackId}::uuid
          AND sm.object_key = ${row.object_key}
          AND sm.storage_purpose = 'ARCHIVE'
          AND sm.validation_status = 'VALID'
        LIMIT 1
        FOR SHARE OF ta, sm, lt
      `;
      if (currentMapping[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Archive track not found");
    });
    return NextResponse.json(
      { url, expiresInSeconds: 60 },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  { rateLimit: { limit: 60, windowMs: 60_000 } },
);
