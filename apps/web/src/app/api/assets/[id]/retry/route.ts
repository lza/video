import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { ApiError, emptyBodySchema, parseUuidPath, withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async (_request, context) => {
    const assetId = context.url.pathname.split("/").at(-2);
    if (assetId === undefined)
      throw new ApiError(400, "VALIDATION_ERROR", "Missing Asset ID");
    const jobId = uuidv7();
    await writeSql.begin(async (tx) => {
      const rows = await tx<{ id: string }[]>`
      UPDATE media_assets SET status = 'TRANSCODING', progress_percent = 0,
        failure_stage = NULL, failure_reason = NULL, updated_at = now()
      WHERE id = ${assetId}::uuid AND status = 'FAILED'
      RETURNING id
    `;
      if (rows.length !== 1)
        throw new ApiError(
          409,
          "CONFLICT",
          "Only FAILED Assets can be retried",
        );
      const source = await tx<{ object_key: string | null; byte_size: string }[]>`
      SELECT object_key, byte_size FROM source_resources
      WHERE asset_id = ${assetId}::uuid AND source_kind = 'VIDEO'
      ORDER BY created_at LIMIT 1
    `;
      if (source[0] === undefined || source[0].object_key === null) {
        throw new ApiError(409, "CONFLICT", "Source resource is unavailable");
      }
      await tx`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
      VALUES (${uuidv7()}::uuid, ${assetId}::uuid, 'START_MASTER',
        ${JSON.stringify({ assetId, jobId, rawKey: source[0].object_key, rawExtension: source[0].object_key.slice(source[0].object_key.lastIndexOf(".")), rawFileSize: Number(source[0].byte_size) })}::jsonb)
    `;
    });
    return NextResponse.json(
      { assetId, status: "TRANSCODING", jobId },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: emptyBodySchema,
    readOnlyWrite: true,
    rateLimit: { limit: 60, windowMs: 60_000, burst: { limit: 15, windowMs: 10_000 } },
  },
);
